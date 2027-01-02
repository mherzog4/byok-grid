import {
  type AssistantQuestionInput,
  type CellValue,
  isLlmTextConnector,
} from '@byok-table/domain';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { type SqliteDatabase, withSqliteWriteTransaction } from './client';
import { requireSqliteConnectorExecutionAllowed } from './connector-revocations';
import { getSqliteGridSnapshot } from './grid';
import { SqliteGridValidationError } from './grid-errors';
import {
  assistantQuestions,
  credentials,
  outboxEvents,
  workspaceKeys,
} from './schema';

export interface SqliteAssistantQuestion {
  answer: string | null;
  connectorId: string;
  createdAt: Date;
  errorMessage: string | null;
  id: string;
  question: string;
  status: (typeof assistantQuestions.$inferSelect)['status'];
  totalTokens: number | null;
}

interface TableScope {
  tableId: string;
  userId: string;
  workspaceId: string;
}

/** Store a question and queue it for the worker. The web app never sees the key. */
export async function askSqliteTable(
  db: SqliteDatabase,
  scope: TableScope & {
    connectorId: string;
    /** The installed built-in version, checked against workspace revocations. */
    connectorVersion: string;
    credentialId: string | null;
    question: string;
  }
): Promise<SqliteAssistantQuestion> {
  // Access check: the asker must be able to read the table.
  await getSqliteGridSnapshot(db, scope, { limit: 1 });
  const question = scope.question.trim();
  if (question.length === 0 || question.length > 2_000) {
    throw new SqliteGridValidationError(
      'A question needs 1 to 2,000 characters.'
    );
  }
  if (!isLlmTextConnector(scope.connectorId)) {
    throw new SqliteGridValidationError(
      'Choose an AI provider to answer the question.'
    );
  }
  await requireSqliteConnectorExecutionAllowed(db, scope.workspaceId, {
    artifactSha256: null,
    connectorId: scope.connectorId,
    connectorVersion: scope.connectorVersion,
    publisherKeyIds: [],
  });
  if (scope.connectorId !== 'local_model') {
    const [credential] = scope.credentialId
      ? await db
          .select({ id: credentials.id })
          .from(credentials)
          .where(
            and(
              eq(credentials.id, scope.credentialId),
              eq(credentials.workspaceId, scope.workspaceId),
              eq(credentials.connectorId, scope.connectorId),
              isNull(credentials.revokedAt)
            )
          )
          .limit(1)
      : [];
    if (!credential) {
      throw new SqliteGridValidationError(
        'The AI credential is missing or revoked.'
      );
    }
  }
  return withSqliteWriteTransaction(db, async (tx) => {
    const [created] = await tx
      .insert(assistantQuestions)
      .values({
        connectorId: scope.connectorId,
        credentialId:
          scope.connectorId === 'local_model' ? null : scope.credentialId,
        question,
        tableId: scope.tableId,
        userId: scope.userId,
        workspaceId: scope.workspaceId,
      })
      .returning();
    const payload: AssistantQuestionInput = {
      questionId: created!.id,
      workspaceId: scope.workspaceId,
    };
    await tx.insert(outboxEvents).values({
      aggregateId: created!.id,
      aggregateType: 'assistant_question',
      eventType: 'table.assistant_question_requested',
      payload,
      workspaceId: scope.workspaceId,
    });
    return toSummary(created!);
  });
}

export async function listSqliteAssistantQuestions(
  db: SqliteDatabase,
  scope: TableScope
): Promise<SqliteAssistantQuestion[]> {
  await getSqliteGridSnapshot(db, scope, { limit: 1 });
  const items = await db
    .select()
    .from(assistantQuestions)
    .where(
      and(
        eq(assistantQuestions.workspaceId, scope.workspaceId),
        eq(assistantQuestions.tableId, scope.tableId)
      )
    )
    .orderBy(desc(assistantQuestions.createdAt))
    .limit(20);
  return items.reverse().map(toSummary);
}

export interface SqliteAssistantExecution {
  connectorId: string;
  credential: typeof credentials.$inferSelect | null;
  prompt: string;
  question: typeof assistantQuestions.$inferSelect;
  workspaceKey: typeof workspaceKeys.$inferSelect | null;
}

const MAXIMUM_TABLE_CONTEXT_CHARACTERS = 60_000;

/**
 * Claim a queued question and build its prompt from the current table, read
 * with the asker's own access. Returns null when it was already handled.
 */
export async function startSqliteAssistantQuestion(
  db: SqliteDatabase,
  input: AssistantQuestionInput
): Promise<SqliteAssistantExecution | null> {
  const claimed = await withSqliteWriteTransaction(db, async (tx) => {
    const [question] = await tx
      .update(assistantQuestions)
      .set({ startedAt: new Date(), status: 'running', updatedAt: new Date() })
      .where(
        and(
          eq(assistantQuestions.id, input.questionId),
          eq(assistantQuestions.workspaceId, input.workspaceId),
          eq(assistantQuestions.status, 'queued')
        )
      )
      .returning();
    return question ?? null;
  });
  if (!claimed) return null;
  if (!claimed.userId) {
    await failSqliteAssistantQuestion(
      db,
      input,
      'The asking user no longer exists.'
    );
    return null;
  }
  const snapshot = await getSqliteGridSnapshot(
    db,
    {
      tableId: claimed.tableId,
      userId: claimed.userId,
      workspaceId: claimed.workspaceId,
    },
    { limit: 200 }
  );
  const header = snapshot.columns.map((column) => column.name);
  const lines = [header.join('\t')];
  let length = lines[0]!.length;
  for (const row of snapshot.rows) {
    const line = snapshot.columns
      .map((column) => formatCell(row.cells[column.id]?.value))
      .join('\t');
    if (length + line.length > MAXIMUM_TABLE_CONTEXT_CHARACTERS) {
      lines.push('… (more rows omitted)');
      break;
    }
    lines.push(line);
    length += line.length + 1;
  }
  const prompt = [
    `Table "${snapshot.table.name}" (tab-separated, first ${snapshot.rows.length} rows):`,
    '<table>',
    ...lines,
    '</table>',
    '',
    `Question: ${claimed.question}`,
  ].join('\n');

  const [credential] = claimed.credentialId
    ? await db
        .select()
        .from(credentials)
        .where(
          and(
            eq(credentials.id, claimed.credentialId),
            eq(credentials.workspaceId, claimed.workspaceId),
            isNull(credentials.revokedAt)
          )
        )
        .limit(1)
    : [];
  if (claimed.credentialId && !credential) {
    await failSqliteAssistantQuestion(
      db,
      input,
      'The AI credential is missing or revoked.'
    );
    return null;
  }
  const [workspaceKey] = await db
    .select()
    .from(workspaceKeys)
    .where(eq(workspaceKeys.workspaceId, claimed.workspaceId))
    .limit(1);
  return {
    connectorId: claimed.connectorId,
    credential: credential ?? null,
    prompt,
    question: claimed,
    workspaceKey: workspaceKey ?? null,
  };
}

export async function completeSqliteAssistantQuestion(
  db: SqliteDatabase,
  input: AssistantQuestionInput & { answer: string; totalTokens: number | null }
): Promise<void> {
  await db
    .update(assistantQuestions)
    .set({
      answer: input.answer.slice(0, 20_000),
      status: 'succeeded',
      totalTokens: input.totalTokens,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(assistantQuestions.id, input.questionId),
        eq(assistantQuestions.workspaceId, input.workspaceId)
      )
    );
}

export async function failSqliteAssistantQuestion(
  db: SqliteDatabase,
  input: AssistantQuestionInput,
  message: string
): Promise<void> {
  await db
    .update(assistantQuestions)
    .set({
      errorMessage: message.slice(0, 500),
      status: 'failed',
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(assistantQuestions.id, input.questionId),
        eq(assistantQuestions.workspaceId, input.workspaceId)
      )
    );
}

function formatCell(value: CellValue | undefined): string {
  if (!value || value.type === 'empty') return '';
  const text =
    value.type === 'json' ? JSON.stringify(value.value) : String(value.value);
  return text.replace(/[\t\n\r]+/g, ' ').slice(0, 500);
}

function toSummary(
  item: typeof assistantQuestions.$inferSelect
): SqliteAssistantQuestion {
  return {
    answer: item.answer,
    connectorId: item.connectorId,
    createdAt: item.createdAt,
    errorMessage: item.errorMessage,
    id: item.id,
    question: item.question,
    status: item.status,
    totalTokens: item.totalTokens,
  };
}
