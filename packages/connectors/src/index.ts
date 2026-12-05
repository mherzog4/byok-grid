import {
  canonicalizeConnectorManifest,
  createConnectorCapability,
  createConnectorManifest,
  executeAction,
  connectorManifestSchema,
  type ConnectorCapability,
  type ConnectorExecutionContext,
  type ConnectorManifest,
} from '@byok-grid/connector-sdk';
import hunter100ManifestJson from '../catalog/hunter-1.0.0.json';
import hunter110ManifestJson from '../catalog/hunter-1.1.0.json';
import { createHash } from 'node:crypto';
import { httpConnector } from './http';
import { hubSpotConnector } from './hubspot';
import { hunterConnector } from './hunter';
import { openAIConnector } from './openai';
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
export {
  openAIConnector,
  openAICredentialSchema,
  OpenAIProviderUnavailableError,
} from './openai';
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
  observeSandboxRunnerHealth,
  sandboxEffectBudget,
  signSandboxRunnerRequest,
  VerifiedSandboxConnectorError,
  type SandboxConnectorExecution,
  type SandboxRunnerClientConfig,
  type VerifiedSandboxConnectorExecution,
  type VerifiedSandboxConnectorIdentity,
} from './sandbox-runner-client';
export {
  compileSandboxJsonSchema,
  sandboxJsonSchemaMatches,
} from './sandbox-schema';

const builtInConnectorRegistry = [
  {
    definition: httpConnector,
    manifest: createConnectorManifest(httpConnector),
  },
  {
    definition: hubSpotConnector,
    manifest: createConnectorManifest(hubSpotConnector),
  },
  {
    definition: hunterConnector,
    manifest: createConnectorManifest(hunterConnector),
  },
  {
    definition: openAIConnector,
    manifest: createConnectorManifest(openAIConnector),
  },
] as const;

export const builtInConnectorManifests: readonly ConnectorManifest[] =
  builtInConnectorRegistry.map(({ manifest }) => manifest);

const previousBuiltInVersions = new Map([
  ['http', '1.0.0'],
  ['openai', '1.0.0'],
]);

const historicalHunterManifests: readonly ConnectorManifest[] = [
  parseHistoricalConnectorManifest(hunter110ManifestJson),
  parseHistoricalConnectorManifest(hunter100ManifestJson),
];
const historicalBuiltInConnectorManifests: readonly ConnectorManifest[] = [
  ...historicalHunterManifests,
  ...historicalBuiltIns(),
];

function historicalBuiltIns(): ConnectorManifest[] {
  const result: ConnectorManifest[] = [];
  for (const manifest of builtInConnectorManifests) {
    const version = previousBuiltInVersions.get(manifest.id);
    if (!version) continue;
    result.push({
      ...manifest,
      actions: manifest.actions.map((action) => ({
        ...action,
        resultSemantics: { kind: 'always_match' as const },
      })),
      protocolVersion: '1.1',
      version,
    });
  }
  return result;
}

function parseHistoricalConnectorManifest(value: unknown): ConnectorManifest {
  const parsed = connectorManifestSchema.parse(value);
  // SAFETY: The runtime connector manifest schema validated every field. This cast only bridges duplicate package type identities in the workspace build.
  return parsed as unknown as ConnectorManifest;
}

const allBuiltInConnectorManifests: readonly ConnectorManifest[] = [
  ...builtInConnectorManifests,
  ...historicalBuiltInConnectorManifests,
];

export function getRollbackCompatibleConnectorIdentity(input: {
  id: string;
  protocolVersion: '1.0' | '1.1' | '1.2';
  version: string;
}): { protocolVersion: '1.0' | '1.1'; version: string } | undefined {
  const builtInVersions = allBuiltInConnectorManifests
    .filter((manifest) => manifest.id === input.id)
    .sort((left, right) =>
      right.version.localeCompare(left.version, undefined, { numeric: true })
    );
  if (builtInVersions.length === 0) {
    return input.protocolVersion === '1.2'
      ? undefined
      : { protocolVersion: input.protocolVersion, version: input.version };
  }
  const index = builtInVersions.findIndex(
    (manifest) => manifest.version === input.version
  );
  const rollback =
    index >= 0
      ? builtInVersions
          .slice(index + 1)
          .find((manifest) => manifest.protocolVersion !== '1.2')
      : undefined;
  if (rollback && rollback.protocolVersion !== '1.2') {
    return {
      protocolVersion: rollback.protocolVersion,
      version: rollback.version,
    };
  }
  const requested = index >= 0 ? builtInVersions[index] : undefined;
  if (!requested || requested.protocolVersion === '1.2') return undefined;
  return {
    protocolVersion: requested.protocolVersion,
    version: requested.version,
  };
}

export function projectConnectorCapability(
  manifest: ConnectorManifest
): ConnectorCapability {
  const manifestSha256 = createHash('sha256')
    .update(canonicalizeConnectorManifest(manifest))
    .digest('hex');
  return createConnectorCapability(manifest, manifestSha256);
}

export const builtInConnectorCapabilities: readonly ConnectorCapability[] =
  builtInConnectorManifests
    .map(projectConnectorCapability)
    .sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    );

export function listConnectorCapabilities(
  sandboxConnectors: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
): readonly ConnectorCapability[] {
  return listConnectorManifests(sandboxConnectors).map(
    projectConnectorCapability
  );
}

export function listConnectorCatalog(
  sandboxConnectors: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
) {
  return listConnectorCapabilities(sandboxConnectors).map((capability) => {
    const community = getSandboxConnector(
      capability.id,
      capability.version,
      sandboxConnectors
    );
    return {
      ...capability,
      actions: capability.actions.map((action) => ({
        ...action,
        hosts:
          action.hostPolicy.kind === 'fixed'
            ? [...action.hostPolicy.hosts]
            : [],
        outputType: action.cellOutput.valueType,
      })),
      artifactSha256: community?.artifact.sha256 ?? null,
      publisherKeyIds: community?.publisherKeyIds ?? [],
      registrySha256: community?.registrySha256 ?? null,
    };
  });
}

export function getBuiltInConnectorManifest(
  connectorId: string,
  connectorVersion?: string
): ConnectorManifest | undefined {
  return (
    connectorVersion ? allBuiltInConnectorManifests : builtInConnectorManifests
  ).find(
    (manifest) =>
      manifest.id === connectorId &&
      (connectorVersion === undefined || manifest.version === connectorVersion)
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
    const builtIn = getBuiltInConnectorManifest(connectorId, connectorVersion);
    if (builtIn) return builtIn;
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
  const installed = builtInConnectorRegistry.find(
    ({ definition }) => definition.id === connectorId
  );
  if (installed) return installed.definition.credentialSchema;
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
  connectorVersion: string;
  context: ConnectorExecutionContext;
  credential: unknown;
  input: unknown;
}): Promise<unknown> {
  if (!getBuiltInConnectorManifest(args.connectorId, args.connectorVersion)) {
    throw new Error(
      `Unknown built-in connector ${args.connectorId}@${args.connectorVersion}.`
    );
  }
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
  if (
    args.connectorId === hubSpotConnector.id &&
    args.actionId === 'search_changed_contacts'
  ) {
    return executeAction({
      action: hubSpotConnector.actions.search_changed_contacts,
      context: args.context,
      credential: args.credential,
      credentialSchema: hubSpotConnector.credentialSchema,
      input: args.input,
    });
  }
  if (
    args.connectorId === hubSpotConnector.id &&
    args.actionId === 'update_contact'
  ) {
    return executeAction({
      action: hubSpotConnector.actions.update_contact,
      context: args.context,
      credential: args.credential,
      credentialSchema: hubSpotConnector.credentialSchema,
      input: args.input,
    });
  }
  if (
    args.connectorId === openAIConnector.id &&
    args.actionId === 'generate_text'
  ) {
    return executeAction({
      action: openAIConnector.actions.generate_text,
      context: args.context,
      credential: args.credential,
      credentialSchema: openAIConnector.credentialSchema,
      input: args.input,
    });
  }
  throw new Error(
    `Unknown connector action ${args.connectorId}.${args.actionId}.`
  );
}
