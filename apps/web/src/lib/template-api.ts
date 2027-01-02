import type {
  SqliteCredentialMetadata,
  SqliteTemplateImportPreview,
  SqliteTemplateImportResult,
} from '@byok-table/db';
import type { ConnectorActionReadiness } from './connector-readiness';
import type { ByokGtmCredentialSelection } from './byok-gtm-template';

/** Stable content and connector identities shown by the BYOK GTM template card. */
export const BYOK_GTM_TEMPLATE_CARD = {
  boundary: [
    'Base run: 4 Hunter requests and 4 OpenAI requests.',
    'Worst case: 12 Hunter attempts; OpenAI failures are terminal, so 4 OpenAI attempts.',
    'OpenAI max output: 32 tokens each · 128 total.',
    'Outbound delivery is disabled. Explicit confirmation is required before adding a webhook or HubSpot.',
  ],
  description: '4 synthetic companies · Hunter + OpenAI · no outbound delivery',
  requirements: [
    {
      actionId: 'domain_search',
      connectorId: 'hunter',
      connectorVersion: '1.2.0',
      label: 'Hunter',
    },
    {
      actionId: 'generate_text',
      connectorId: 'openai',
      connectorVersion: '1.1.0',
      label: 'OpenAI',
    },
  ],
  title: 'BYOK GTM company qualification',
} as const;

/** Returns active credentials for one template connector. */
export function activeTemplateCredentials(
  credentials: readonly SqliteCredentialMetadata[],
  connectorId: string
): readonly SqliteCredentialMetadata[] {
  return credentials.filter(
    (credential) =>
      credential.connectorId === connectorId && credential.revokedAt === null
  );
}

/** Reports whether issue #83 permits all required template actions. */
export function byokGtmReadinessAllowsInstall(
  readiness: readonly ConnectorActionReadiness[]
): boolean {
  return BYOK_GTM_TEMPLATE_CARD.requirements.every((requirement) =>
    readiness.some(
      (item) =>
        item.connectorId === requirement.connectorId &&
        item.actionId === requirement.actionId &&
        item.ready
    )
  );
}

/** Previews the committed BYOK GTM template with active credential selections. */
export function previewByokGtmTemplate(
  workspaceId: string,
  credentials: ByokGtmCredentialSelection
): Promise<SqliteTemplateImportPreview> {
  return requestTemplateImport(
    `/api/workspaces/${workspaceId}/template-imports/preview`,
    { credentials }
  );
}

/** Installs the exact BYOK GTM template preview as an unpublished draft. */
export function applyByokGtmTemplate(
  workspaceId: string,
  input: Readonly<{
    credentials: ByokGtmCredentialSelection;
    digest: string;
  }>
): Promise<SqliteTemplateImportResult> {
  return requestTemplateImport(
    `/api/workspaces/${workspaceId}/template-imports`,
    input
  );
}

async function requestTemplateImport<T>(
  url: string,
  body: unknown
): Promise<T> {
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  // SAFETY: The authenticated server route owns this response contract; callers select its exact success type.
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(result.error ?? 'The template request failed.');
  }
  return result;
}
