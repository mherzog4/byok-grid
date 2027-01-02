import {
  ConnectorError,
  getSandboxConnector,
  loadSandboxConnectorRegistry,
  type InstalledSandboxConnector,
} from '@byok-table/connectors';

export function requirePinnedSandboxConnector(
  identity: {
    artifactSha256: string | null;
    connectorId: string;
    connectorVersion: string;
    publisherKeyIds: readonly string[];
    registrySha256: string | null;
  },
  installed: readonly InstalledSandboxConnector[] = loadSandboxConnectorRegistry()
): InstalledSandboxConnector {
  const connector = getSandboxConnector(
    identity.connectorId,
    identity.connectorVersion,
    installed
  );
  if (!connector) {
    throw new ConnectorError(
      'invalid_input',
      `Sandbox connector ${identity.connectorId}@${identity.connectorVersion} is not installed.`,
      false
    );
  }
  if (
    identity.artifactSha256 === null ||
    connector.artifact.sha256 !== identity.artifactSha256 ||
    connector.registrySha256 !== identity.registrySha256 ||
    [...connector.publisherKeyIds].sort().join('\n') !==
      [...identity.publisherKeyIds].sort().join('\n')
  ) {
    throw new ConnectorError(
      'policy',
      `Sandbox connector ${identity.connectorId}@${identity.connectorVersion} no longer matches its pinned registry identity.`,
      false
    );
  }
  return connector;
}
