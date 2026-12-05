import {
  latestSqliteWorkerHeartbeat,
  listSqliteCredentialMetadata,
  listSqliteWorkspaceConnectorRevocations,
  SqliteTemplateValidationError,
  type SqliteDatabase,
} from '@byok-grid/db';
import {
  listConnectorCapabilities,
  loadSandboxConnectorRegistry,
} from '@byok-grid/connectors';
import { templateBundleSchema, type TemplateBundle } from '@byok-grid/domain';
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

/** Rejects template preview or apply when issue #83 reports a blocked required action. */
export async function requireByokGtmTemplateReadiness(
  db: SqliteDatabase,
  scope: { readonly userId: string; readonly workspaceId: string }
): Promise<void> {
  const sandboxConnectors = loadSandboxConnectorRegistry();
  const [credentials, revocations, workerHeartbeat, communityWorkerHeartbeat] =
    await Promise.all([
      listSqliteCredentialMetadata(db, scope),
      listSqliteWorkspaceConnectorRevocations(db, scope),
      latestSqliteWorkerHeartbeat(db),
      latestSqliteWorkerHeartbeat(db, 'community'),
    ]);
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
  if (blocked.length > 0) {
    throw new SqliteTemplateValidationError(
      `Template readiness is blocked: ${blocked.join('; ')}.`
    );
  }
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
