import generatedCatalog from '../catalog/built-in-capabilities.json';

const httpCatalogEntry = generatedCatalog.find(({ id }) => id === 'http');
if (!httpCatalogEntry) {
  throw new Error('The built-in HTTP connector catalog entry is missing.');
}
if (
  !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(httpCatalogEntry.version)
) {
  throw new Error('The built-in HTTP connector version is invalid.');
}
if (!/^[0-9a-f]{64}$/.test(httpCatalogEntry.manifestSha256)) {
  throw new Error('The built-in HTTP connector manifest digest is invalid.');
}
const protocolVersion = httpCatalogEntry.protocolVersion;
if (
  protocolVersion !== '1.0' &&
  protocolVersion !== '1.1' &&
  protocolVersion !== '1.2'
) {
  throw new Error('The built-in HTTP connector protocol version is invalid.');
}

export const builtInHttpConnectorIdentity = Object.freeze({
  connectorId: 'http' as const,
  connectorVersion: httpCatalogEntry.version,
  manifestSha256: httpCatalogEntry.manifestSha256,
  protocolVersion,
});
