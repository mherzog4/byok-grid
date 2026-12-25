import {
  createConnectorManifest,
  executeAction,
  type ConnectorExecutionContext,
  type ConnectorManifest,
} from '@byok-grid/connector-sdk';
import { httpConnector } from './http';
import { hubSpotConnector } from './hubspot';
import { hunterConnector } from './hunter';
import { openAIConnector } from './openai';
import { anthropicConnector } from './anthropic';
import { demoConnector } from './demo';
import { openRouterConnector } from './openrouter';
import {
  createLocalModelConnector,
  createLocalModelEgressFetch,
  readLocalModelBaseUrl,
} from './local-model';
import { webhookSigningCredentialSchema } from './webhook';
import {
  loadSandboxConnectorRegistry,
  type InstalledSandboxConnector,
} from './sandbox-registry';

export * from '@byok-grid/connector-sdk';
export {
  guardedEgressDispatcher,
  guardedEgressFetch,
  isBlockedEgressAddress,
} from './guarded-egress';
export { httpConnector, httpCredentialSchema } from './http';
export {
  HUBSPOT_API_HOST,
  hubSpotConnector,
  hubSpotCredentialSchema,
  HubSpotWritebackError,
} from './hubspot';
export { hunterConnector, hunterCredentialSchema } from './hunter';
export { openAIConnector, openAICredentialSchema } from './openai';
export { anthropicConnector, anthropicCredentialSchema } from './anthropic';
export { demoConnector } from './demo';
export { openRouterConnector, openRouterCredentialSchema } from './openrouter';
export { llmTextOutputSchema, type LlmTextOutput } from './llm-text';
export {
  createLocalModelConnector,
  createLocalModelEgressFetch,
  readLocalModelBaseUrl,
} from './local-model';

// ponytail: read once at startup; restart the web and worker after changing it.
const localModelBaseUrl = readLocalModelBaseUrl();
const localModelConnector = localModelBaseUrl
  ? createLocalModelConnector(localModelBaseUrl)
  : null;
/** Present only when the operator configured BYOK_GRID_LOCAL_MODEL_URL. */
export const localModelEgressFetch = localModelBaseUrl
  ? createLocalModelEgressFetch(localModelBaseUrl)
  : null;
export {
  webhookSigningCredentialSchema,
  type WebhookSigningCredential,
} from './webhook';
export {
  buildWebhookHeaders,
  classifyWebhookStatus,
  WebhookHttpError,
} from './webhook-delivery-policy';
export {
  loadSandboxConnectorRegistry,
  parseSandboxConnectorRegistry,
  summarizeInstalledSandboxConnectors,
  type InstalledSandboxConnectorSummary,
  type InstalledSandboxConnector,
} from './sandbox-registry';
export {
  executeSandboxConnector,
  sandboxEffectBudget,
  signSandboxRunnerRequest,
  type SandboxConnectorExecution,
  type SandboxRunnerClientConfig,
} from './sandbox-runner-client';
export {
  compileSandboxJsonSchema,
  sandboxJsonSchemaMatches,
} from './sandbox-schema';

export const builtInConnectorManifests: readonly ConnectorManifest[] = [
  createConnectorManifest(httpConnector),
  createConnectorManifest(hunterConnector),
  createConnectorManifest(openAIConnector),
  createConnectorManifest(anthropicConnector),
  createConnectorManifest(openRouterConnector),
  createConnectorManifest(demoConnector),
  ...(localModelConnector ? [createConnectorManifest(localModelConnector)] : []),
];

const llmTextConnectors = [openAIConnector, anthropicConnector, openRouterConnector] as const;

export function getBuiltInConnectorManifest(
  connectorId: string
): ConnectorManifest | undefined {
  return builtInConnectorManifests.find(
    (manifest) => manifest.id === connectorId
  );
}

export function listConnectorManifests(
  sandboxConnectors: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
): readonly ConnectorManifest[] {
  return [
    ...builtInConnectorManifests,
    ...sandboxConnectors
      .filter(({ catalog }) => catalog)
      .map(({ manifest }) => manifest),
  ];
}

export function getConnectorManifest(
  connectorId: string,
  connectorVersion?: string,
  sandboxConnectors: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
): ConnectorManifest | undefined {
  if (connectorVersion !== undefined) {
    const builtIn = getBuiltInConnectorManifest(connectorId);
    if (builtIn?.version === connectorVersion) return builtIn;
    return sandboxConnectors.find(
      ({ manifest }) =>
        manifest.id === connectorId && manifest.version === connectorVersion
    )?.manifest;
  }
  return listConnectorManifests(sandboxConnectors).find(
    (manifest) => manifest.id === connectorId
  );
}

export function getSandboxConnector(
  connectorId: string,
  connectorVersion: string,
  sandboxConnectors: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
): InstalledSandboxConnector | undefined {
  return sandboxConnectors.find(
    ({ manifest }) =>
      manifest.id === connectorId && manifest.version === connectorVersion
  );
}

export function getBuiltInCredentialSchema(connectorId: string) {
  if (connectorId === httpConnector.id) return httpConnector.credentialSchema;
  if (connectorId === hunterConnector.id)
    return hunterConnector.credentialSchema;
  if (connectorId === hubSpotConnector.id)
    return hubSpotConnector.credentialSchema;
  const llm = llmTextConnectors.find((connector) => connector.id === connectorId);
  if (llm) return llm.credentialSchema;
  if (connectorId === 'webhook') return webhookSigningCredentialSchema;
  return undefined;
}

export function getBuiltInActionPolicy(connectorId: string, actionId: string) {
  return getBuiltInConnectorManifest(connectorId)?.actions.find(
    (action) => action.id === actionId
  )?.hostPolicy;
}

export function getBuiltInActionCellOutput(
  connectorId: string,
  actionId: string
) {
  return getBuiltInConnectorManifest(connectorId)?.actions.find(
    (action) => action.id === actionId
  )?.cellOutput;
}

export async function executeBuiltInAction(args: {
  actionId: string;
  connectorId: string;
  context: ConnectorExecutionContext;
  credential: unknown;
  input: unknown;
}): Promise<unknown> {
  if (args.connectorId === httpConnector.id && args.actionId === 'request') {
    return executeAction({
      action: httpConnector.actions.request,
      context: args.context,
      credential: args.credential,
      credentialSchema: httpConnector.credentialSchema,
      input: args.input,
    });
  }
  if (
    args.connectorId === hunterConnector.id &&
    args.actionId === 'domain_search'
  ) {
    return executeAction({
      action: hunterConnector.actions.domain_search,
      context: args.context,
      credential: args.credential,
      credentialSchema: hunterConnector.credentialSchema,
      input: args.input,
    });
  }
  const llm = llmTextConnectors.find(
    (connector) => connector.id === args.connectorId
  );
  if (llm && args.actionId === 'generate_text') {
    return executeAction({
      action: llm.actions.generate_text,
      context: args.context,
      credential: args.credential,
      credentialSchema: llm.credentialSchema,
      input: args.input,
    });
  }
  if (args.connectorId === demoConnector.id && args.actionId === 'company_lookup') {
    return executeAction({
      action: demoConnector.actions.company_lookup,
      context: args.context,
      credential: args.credential,
      credentialSchema: demoConnector.credentialSchema,
      input: args.input,
    });
  }
  if (
    localModelConnector &&
    args.connectorId === localModelConnector.id &&
    args.actionId === 'generate_text'
  ) {
    return executeAction({
      action: localModelConnector.actions.generate_text,
      context: args.context,
      credential: args.credential,
      credentialSchema: localModelConnector.credentialSchema,
      input: args.input,
    });
  }
  throw new Error(
    `Unknown connector action ${args.connectorId}.${args.actionId}.`
  );
}
