import { parseMasterKey } from '@byok-table/security';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, type SqliteDatabaseHandle } from './client';
import {
  createSqliteWorkspaceConnectorRevocation,
  SqliteConnectorRevokedError,
} from './connector-revocations';
import { createSqliteEncryptedCredential } from './credentials';
import {
  createSqliteConnectorActionColumn,
  createSqliteHttpWaterfallColumn,
  markSqliteCellRunRunning,
  markSqliteCellRunSucceeded,
  queueSqliteEnrichmentCellRun,
  SqliteEnrichmentConditionNotMetError,
} from './enrichments';
import { createSqliteGridRow, writeSqliteGridCell } from './grid';
import { SqliteGridConflictError } from './grid-errors';
import { migrateSqliteDatabase } from './migrate';
import {
  checkSqliteProviderBudget,
  evaluateSqliteColumns,
  getSqliteCellHistory,
  getSqliteWaterfallInsights,
  listSqliteProviderSpend,
  reorderSqliteWaterfallProviders,
  restoreSqliteCellFromRun,
  setSqliteProviderBudget,
  updateSqliteColumnSettings,
} from './run-insights';
import { createSqliteInputColumn, createSqliteWorkspaceTable } from './tables';
import {
  listSqliteConnectorInstalls,
  setSqliteConnectorInstalled,
} from './connector-installs';
import {
  askSqliteTable,
  completeSqliteAssistantQuestion,
  listSqliteAssistantQuestions,
  startSqliteAssistantQuestion,
} from './assistant';

const userId = '00000000-0000-4000-8000-000000000701';
const workspaceId = '00000000-0000-4000-8000-000000000702';

describe('SQLite run insights', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;

  beforeEach(async () => {
    databasePath = join(tmpdir(), `byok-grid-insights-${randomUUID()}.sqlite`);
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.client.executeMultiple(`
      insert into users (id, email, name)
        values ('${userId}', 'insights@example.test', 'Insights Owner');
      insert into workspaces (id, name, slug)
        values ('${workspaceId}', 'Insights', 'insights');
      insert into workspace_members (workspace_id, user_id, role)
        values ('${workspaceId}', '${userId}', 'owner');
    `);
  });

  afterEach(() => {
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  async function seedAiColumn() {
    const table = await createSqliteWorkspaceTable(handle.db, {
      firstColumnName: 'Company',
      firstColumnValueType: 'text',
      name: 'Accounts',
      userId,
      workspaceId,
    });
    const scope = { tableId: table.id, userId, workspaceId };
    const row = await createSqliteGridRow(handle.db, scope);
    await writeSqliteGridCell(handle.db, {
      ...scope,
      columnId: table.firstColumn.id,
      expectedVersion: 0,
      rowId: row.id,
      value: { type: 'text', value: 'Acme' },
    });
    const masterKey = parseMasterKey(
      'insights-v1',
      randomBytes(32).toString('base64')
    );
    const credential = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey,
      name: 'OpenAI',
      secret: { apiKey: 'never-read-here' },
      userId,
      workspaceId,
    });
    masterKey.value.fill(0);
    const column = await createSqliteConnectorActionColumn(handle.db, {
      ...scope,
      actionId: 'generate_text',
      connectorId: 'openai',
      connectorVersion: '1.0.0',
      credentialId: credential.id,
      inputBindings: {
        max_output_tokens: { kind: 'literal', value: 16 },
        model: { kind: 'literal', value: 'gpt-5.6-luna' },
        prompt: { columnId: table.firstColumn.id, kind: 'column' },
      },
      name: 'Segment',
      outputValueType: 'text',
      protocolVersion: '1.1',
    });
    const run = async (text: string, tokens: number) => {
      const queued = await queueSqliteEnrichmentCellRun(handle.db, {
        ...scope,
        columnId: column.id,
        rowId: row.id,
      });
      expect(await markSqliteCellRunRunning(handle.db, queued)).toBe('ready');
      await markSqliteCellRunSucceeded(handle.db, {
        ...queued,
        connectorId: 'openai',
        outcome: 'match',
        verifiedCommunityIdentity: null,
        output: {
          model: 'gpt-5.6-luna',
          responseId: randomUUID(),
          text,
          usage: {
            inputTokens: tokens - 1,
            outputTokens: 1,
            totalTokens: tokens,
          },
        },
        value: { type: 'text', value: text },
      });
      return queued;
    };
    return { column, credential, row, run, scope, table };
  }

  it('lists cell history with usage and restores an earlier run', async () => {
    const { column, row, run, scope } = await seedAiColumn();
    const first = await run('B2B', 10);
    await run('B2C', 12);

    const history = await getSqliteCellHistory(handle.db, {
      ...scope,
      columnId: column.id,
      rowId: row.id,
    });
    expect(history.cell?.value).toEqual({ type: 'text', value: 'B2C' });
    expect(history.runs).toHaveLength(2);
    expect(history.runs.map((item) => item.providerUnits)).toContainEqual({
      inputTokens: 9,
      outputTokens: 1,
      totalTokens: 10,
    });

    const restored = await restoreSqliteCellFromRun(handle.db, {
      ...scope,
      columnId: column.id,
      expectedVersion: history.cell!.version,
      rowId: row.id,
      runId: first.runId,
      value: { type: 'text', value: 'B2B' },
    });
    expect(restored.version).toBe(history.cell!.version + 1);
    const after = await getSqliteCellHistory(handle.db, {
      ...scope,
      columnId: column.id,
      rowId: row.id,
    });
    expect(after.cell?.value).toEqual({ type: 'text', value: 'B2B' });

    // A stale version must not overwrite a newer value.
    await expect(
      restoreSqliteCellFromRun(handle.db, {
        ...scope,
        columnId: column.id,
        expectedVersion: history.cell!.version,
        rowId: row.id,
        runId: first.runId,
        value: { type: 'text', value: 'B2B' },
      })
    ).rejects.toBeInstanceOf(SqliteGridConflictError);
  });

  it('scores a candidate column against labeled rows', async () => {
    const { column, row, run, scope } = await seedAiColumn();
    await run('  b2b ', 7);
    const expected = await createSqliteInputColumn(handle.db, {
      ...scope,
      name: 'Expected segment',
      valueType: 'text',
    });
    await writeSqliteGridCell(handle.db, {
      ...scope,
      columnId: expected.id,
      expectedVersion: 0,
      rowId: row.id,
      value: { type: 'text', value: 'B2B' },
    });
    const evaluation = await evaluateSqliteColumns(handle.db, {
      ...scope,
      candidateColumnIds: [column.id],
      expectedColumnId: expected.id,
    });
    expect(evaluation.labeledRows).toBe(1);
    expect(evaluation.candidates[0]).toMatchObject({
      accuracy: 1,
      correct: 1,
      totalTokens: 7,
    });
  });

  it('blocks a provider after its request budget is used up', async () => {
    const { run } = await seedAiColumn();
    await setSqliteProviderBudget(handle.db, {
      connectorId: 'openai',
      maxRequests: 1,
      maxTokens: null,
      period: 'day',
      userId,
      workspaceId,
    });
    await run('B2B', 5);
    expect(
      await checkSqliteProviderBudget(handle.db, {
        connectorId: 'openai',
        workspaceId,
      })
    ).toBeNull();
    await run('B2B', 5);
    expect(
      await checkSqliteProviderBudget(handle.db, {
        connectorId: 'openai',
        workspaceId,
      })
    ).toMatch(/request budget/);
    const spend = await listSqliteProviderSpend(handle.db, {
      userId,
      workspaceId,
    });
    expect(spend).toContainEqual({
      budget: { maxRequests: 1, maxTokens: null },
      connectorId: 'openai',
      period: 'day',
      requests: 2,
      tokens: 10,
    });

    // Retries are provider requests too: a run with 3 attempts counts 3 times.
    await handle.client.execute(
      'update cell_runs set attempt = 3 where rowid = (select min(rowid) from cell_runs)'
    );
    const afterRetries = await listSqliteProviderSpend(handle.db, {
      userId,
      workspaceId,
    });
    expect(afterRetries.find((item) => item.period === 'day')?.requests).toBe(
      4
    );
  });

  it('measures waterfall providers and applies a new order', async () => {
    const { row, scope, table } = await seedAiColumn();
    const waterfall = await createSqliteHttpWaterfallColumn(handle.db, {
      ...scope,
      inputColumnId: table.firstColumn.id,
      name: 'Domain waterfall',
      providers: [
        {
          baseUrl: 'https://a.example.test/',
          credentialId: null,
          name: 'A',
          queryParameter: 'q',
          resultPath: 'body.x',
        },
        {
          baseUrl: 'https://b.example.test/',
          credentialId: null,
          name: 'B',
          queryParameter: 'q',
          resultPath: 'body.x',
        },
      ],
    });
    const before = await getSqliteWaterfallInsights(handle.db, {
      ...scope,
      columnId: waterfall.id,
    });
    const [a, b] = before.currentOrder as [string, string];
    for (let index = 0; index < 25; index += 1) {
      const queued = await queueSqliteEnrichmentCellRun(handle.db, {
        ...scope,
        columnId: waterfall.id,
        rowId: row.id,
      });
      await markSqliteCellRunRunning(handle.db, queued);
      await markSqliteCellRunSucceeded(handle.db, {
        ...queued,
        connectorId: 'http_waterfall',
        outcome: 'match',
        verifiedCommunityIdentity: null,
        output: {
          attempts: [
            { outcome: 'no_match', providerId: a, providerName: 'A' },
            { outcome: 'match', providerId: b, providerName: 'B' },
          ],
          kind: 'http_waterfall_result',
        },
        value: { type: 'json', value: { ok: true } },
      });
    }
    const insights = await getSqliteWaterfallInsights(handle.db, {
      ...scope,
      columnId: waterfall.id,
    });
    expect(
      insights.providers.find((item) => item.providerId === b)
    ).toMatchObject({ attempts: 25, matches: 25 });
    expect(insights.suggestedOrder).toEqual([b, a]);
    await reorderSqliteWaterfallProviders(handle.db, {
      ...scope,
      columnId: waterfall.id,
      providerIds: insights.suggestedOrder,
    });
    const reordered = await getSqliteWaterfallInsights(handle.db, {
      ...scope,
      columnId: waterfall.id,
    });
    expect(reordered.currentOrder).toEqual([b, a]);

    // Waterfall columns take a run condition too, and keep the new order.
    await updateSqliteColumnSettings(handle.db, {
      ...scope,
      columnId: waterfall.id,
      runCondition: {
        columnId: table.firstColumn.id,
        operator: 'is_empty',
        value: '',
      },
    });
    await expect(
      queueSqliteEnrichmentCellRun(handle.db, {
        ...scope,
        columnId: waterfall.id,
        rowId: row.id,
      })
    ).rejects.toBeInstanceOf(SqliteEnrichmentConditionNotMetError);
    const afterCondition = await getSqliteWaterfallInsights(handle.db, {
      ...scope,
      columnId: waterfall.id,
    });
    expect(afterCondition.currentOrder).toEqual([b, a]);

    // 25 waterfall runs with 2 provider attempts each = 50 HTTP requests.
    await setSqliteProviderBudget(handle.db, {
      connectorId: 'http',
      maxRequests: 50,
      maxTokens: null,
      period: 'day',
      userId,
      workspaceId,
    });
    const spend = await listSqliteProviderSpend(handle.db, {
      userId,
      workspaceId,
    });
    expect(spend.find((item) => item.connectorId === 'http')?.requests).toBe(
      50
    );
    expect(
      await checkSqliteProviderBudget(handle.db, {
        connectorId: 'http',
        workspaceId,
      })
    ).toBeNull();
    await setSqliteProviderBudget(handle.db, {
      connectorId: 'http',
      maxRequests: 49,
      maxTokens: null,
      period: 'day',
      userId,
      workspaceId,
    });
    expect(
      await checkSqliteProviderBudget(handle.db, {
        connectorId: 'http',
        workspaceId,
      })
    ).toMatch(/request budget/);
    await expect(
      updateSqliteColumnSettings(handle.db, {
        ...scope,
        columnId: waterfall.id,
        literalInputs: { model: 'x' },
      })
    ).rejects.toThrow('Only provider-action columns have literal inputs.');
  });

  it('edits a column and skips rows whose run condition is false', async () => {
    const { column, row, scope, table } = await seedAiColumn();
    const updated = await updateSqliteColumnSettings(handle.db, {
      ...scope,
      columnId: column.id,
      literalInputs: { model: 'gpt-5.6-sol' },
      name: 'Segment v2',
      runCondition: {
        columnId: table.firstColumn.id,
        operator: 'equals',
        value: 'globex',
      },
    });
    expect(updated.name).toBe('Segment v2');
    await expect(
      queueSqliteEnrichmentCellRun(handle.db, {
        ...scope,
        columnId: column.id,
        rowId: row.id,
      })
    ).rejects.toBeInstanceOf(SqliteEnrichmentConditionNotMetError);

    await updateSqliteColumnSettings(handle.db, {
      ...scope,
      columnId: column.id,
      runCondition: {
        columnId: table.firstColumn.id,
        operator: 'equals',
        value: 'ACME',
      },
    });
    const queued = await queueSqliteEnrichmentCellRun(handle.db, {
      ...scope,
      columnId: column.id,
      rowId: row.id,
    });
    const [stored] = await handle.client
      .execute({
        args: [queued.runId],
        sql: 'select input from cell_runs where id = ?',
      })
      .then((result) => result.rows);
    expect(JSON.parse(String(stored?.input))).toMatchObject({
      model: 'gpt-5.6-sol',
    });

    await expect(
      updateSqliteColumnSettings(handle.db, {
        ...scope,
        columnId: column.id,
        literalInputs: { prompt: 'not a literal' },
      })
    ).rejects.toThrow('not an editable literal input');
    await expect(
      updateSqliteColumnSettings(handle.db, {
        ...scope,
        columnId: column.id,
        name: 'Company',
      })
    ).rejects.toBeInstanceOf(SqliteGridConflictError);
  });

  it('queues a table question, builds its prompt, and counts it in spend', async () => {
    const { credential, scope } = await seedAiColumn();
    const asked = await askSqliteTable(handle.db, {
      ...scope,
      connectorId: 'openai',
      connectorVersion: '1.0.0',
      credentialId: credential.id,
      question: 'Which companies are listed?',
    });
    expect(asked.status).toBe('queued');
    const outbox = await handle.client.execute({
      args: [asked.id],
      sql: 'select event_type from outbox_events where aggregate_id = ?',
    });
    expect(outbox.rows[0]?.event_type).toBe(
      'table.assistant_question_requested'
    );

    const execution = await startSqliteAssistantQuestion(handle.db, {
      questionId: asked.id,
      workspaceId,
    });
    expect(execution?.credential?.id).toBe(credential.id);
    expect(execution?.prompt).toContain('Acme');
    expect(execution?.prompt).toContain(
      'Question: Which companies are listed?'
    );
    // A second claim is a no-op: the question is already running.
    expect(
      await startSqliteAssistantQuestion(handle.db, {
        questionId: asked.id,
        workspaceId,
      })
    ).toBeNull();

    await completeSqliteAssistantQuestion(handle.db, {
      answer: 'Acme.',
      questionId: asked.id,
      totalTokens: 40,
      workspaceId,
    });
    const [answered] = await listSqliteAssistantQuestions(handle.db, scope);
    expect(answered).toMatchObject({
      answer: 'Acme.',
      status: 'succeeded',
      totalTokens: 40,
    });

    await setSqliteProviderBudget(handle.db, {
      connectorId: 'openai',
      maxRequests: null,
      maxTokens: 40,
      period: 'day',
      userId,
      workspaceId,
    });
    expect(
      await checkSqliteProviderBudget(handle.db, {
        connectorId: 'openai',
        workspaceId,
      })
    ).toContain('token budget');

    await expect(
      askSqliteTable(handle.db, {
        ...scope,
        connectorId: 'http',
        connectorVersion: '1.0.0',
        credentialId: null,
        question: 'x',
      })
    ).rejects.toThrow('Choose an AI provider');

    // A revoked AI connector cannot take new questions.
    await createSqliteWorkspaceConnectorRevocation(handle.db, {
      reason: 'Provider disabled during incident response.',
      target: { connectorId: 'openai', kind: 'connector' },
      userId,
      workspaceId,
    });
    await expect(
      askSqliteTable(handle.db, {
        ...scope,
        connectorId: 'openai',
        connectorVersion: '1.0.0',
        credentialId: credential.id,
        question: 'Still there?',
      })
    ).rejects.toBeInstanceOf(SqliteConnectorRevokedError);
  });

  it('installs and removes a community connector for one workspace', async () => {
    const scope = { userId, workspaceId };
    await setSqliteConnectorInstalled(handle.db, {
      ...scope,
      connectorId: 'acme_people',
      installed: true,
    });
    await setSqliteConnectorInstalled(handle.db, {
      ...scope,
      connectorId: 'acme_people',
      installed: true,
    });
    expect(await listSqliteConnectorInstalls(handle.db, scope)).toEqual([
      'acme_people',
    ]);
    await setSqliteConnectorInstalled(handle.db, {
      ...scope,
      connectorId: 'acme_people',
      installed: false,
    });
    expect(await listSqliteConnectorInstalls(handle.db, scope)).toEqual([]);
    await expect(
      listSqliteConnectorInstalls(handle.db, {
        userId: '00000000-0000-4000-8000-000000000799',
        workspaceId,
      })
    ).rejects.toThrow('not accessible');
  });
});
