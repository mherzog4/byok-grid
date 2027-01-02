import {
  latestSqliteWorkerHeartbeat,
  listSqliteCredentialMetadata,
  previewSqliteTemplateImport,
  listSqliteWorkspaceConnectorRevocations,
  SqliteConnectorRevocationAccessError,
  SqliteCredentialAccessError,
  SqliteTemplateAccessError,
  SqliteTemplateValidationError,
  templateInstallations,
  type SqliteDatabase,
} from '@byok-table/db';
import {
  listConnectorCapabilities,
  loadSandboxConnectorRegistry,
} from '@byok-table/connectors';
import { templateBundleSchema, type TemplateBundle } from '@byok-table/domain';
import { and, eq } from 'drizzle-orm';
import { projectConnectorReadiness } from './connector-readiness';
import byokGtmTemplateJson from '../../../../examples/templates/byok-gtm/template.json';

export type ByokGtmCredentialSelection = Readonly<{
  hunter: string | null;
  openai: string | null;
}>;

const byokGtmTemplate = templateBundleSchema.parse(byokGtmTemplateJson);

/** Returns the committed BYOK GTM template bundle. */
export function loadByokGtmTemplate(): TemplateBundle {
  return byokGtmTemplate;
}

/** Returns unresolved deployment requirements without failing template preview. */
export async function inspectByokGtmTemplateReadiness(
  db: SqliteDatabase,
  scope: { readonly userId: string; readonly workspaceId: string }
): Promise<string[]> {
  const sandboxConnectors = loadSandboxConnectorRegistry();
  let state: Awaited<ReturnType<typeof loadTemplateReadinessState>>;
  try {
    state = await loadTemplateReadinessState(db, scope);
  } catch (error) {
    if (
      error instanceof SqliteCredentialAccessError ||
      error instanceof SqliteConnectorRevocationAccessError
    ) {
      throw new SqliteTemplateAccessError('Workspace not found.');
    }
    throw error;
  }
  const {
    credentials,
    revocations,
    workerHeartbeat,
    communityWorkerHeartbeat,
  } = state;
  const expectedCommunityRegistrySha256 =
    sandboxConnectors.find(({ registrySha256 }) => registrySha256 !== null)
      ?.registrySha256 ?? null;
  const readiness = projectConnectorReadiness({
    capabilities: listConnectorCapabilities(sandboxConnectors),
    communityConnectors: sandboxConnectors,
    communityWorkerHeartbeat,
    credentials,
    expectedCommunityRegistrySha256,
    now: new Date(),
    revocations,
    sourceColumnCount: 4,
    workerHeartbeat,
  });
  const blocked = byokGtmTemplate.requirements.connectors.flatMap(
    (requirement) => {
      const action = readiness.find(
        (item) =>
          item.connectorId === requirement.connectorId &&
          item.actionId === requirement.actionId
      );
      return action?.ready
        ? []
        : [
            `${requirement.connectorId}.${requirement.actionId}: ${action?.reasons.join(', ') || 'unavailable'}`,
          ];
    }
  );
  return blocked;
}

/** Returns a preview with non-throwing deployment readiness details. */
export async function previewByokGtmTemplateImport(
  db: SqliteDatabase,
  input: Parameters<typeof previewSqliteTemplateImport>[1]
) {
  const preview = await previewSqliteTemplateImport(db, input);
  const unresolved = await inspectByokGtmTemplateReadiness(db, input);
  return {
    ...preview,
    ready: preview.ready && unresolved.length === 0,
    unresolvedRequirements: [...preview.unresolvedRequirements, ...unresolved],
  };
}

/** Rejects apply when deployment requirements are unresolved. */
export async function requireByokGtmTemplateReadiness(
  db: SqliteDatabase,
  scope: { readonly userId: string; readonly workspaceId: string }
): Promise<void> {
  const [installation] = await db
    .select({ id: templateInstallations.id })
    .from(templateInstallations)
    .where(
      and(
        eq(templateInstallations.workspaceId, scope.workspaceId),
        eq(templateInstallations.templateId, byokGtmTemplate.id)
      )
    )
    .limit(1);
  if (installation) return;
  const blocked = await inspectByokGtmTemplateReadiness(db, scope);
  if (blocked.length > 0) {
    throw new SqliteTemplateValidationError(
      `Template readiness is blocked: ${blocked.join('; ')}.`
    );
  }
}

async function loadTemplateReadinessState(
  db: SqliteDatabase,
  scope: { readonly userId: string; readonly workspaceId: string }
) {
  const [credentials, revocations, workerHeartbeat, communityWorkerHeartbeat] =
    await Promise.all([
      listSqliteCredentialMetadata(db, scope),
      listSqliteWorkspaceConnectorRevocations(db, scope),
      latestSqliteWorkerHeartbeat(db),
      latestSqliteWorkerHeartbeat(db, 'community'),
    ]);
  return {
    credentials,
    revocations,
    workerHeartbeat,
    communityWorkerHeartbeat,
  };
}

/** Maps the small public request shape to bundle-local requirement IDs. */
export function byokGtmCredentialSelections(
  selection: ByokGtmCredentialSelection
): Readonly<Record<string, string | null>> {
  return Object.fromEntries(
    byokGtmTemplate.requirements.connectors.map((requirement) => [
      requirement.id,
      requirement.connectorId === 'hunter'
        ? selection.hunter
        : selection.openai,
    ])
  );
}
