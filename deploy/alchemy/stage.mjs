/**
 * @param {string} stage
 * @param {string | undefined} configuredDomain
 * @returns {string | undefined}
 */
export function productionDomainForStage(stage, configuredDomain) {
  if (stage !== 'prod') return undefined;

  const domain = configuredDomain?.trim();
  if (!domain) return undefined;
  if (domain.includes('://') || domain.includes('/') || domain.includes(':')) {
    throw new Error(
      'BYOK_GRID_MARKETING_DOMAIN must be a hostname without a protocol, path, or port.'
    );
  }

  const labels = domain.split('.');
  if (
    domain.length > 253 ||
    labels.length < 2 ||
    labels.some(
      (label) =>
        label.length === 0 ||
        label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/iu.test(label)
    )
  ) {
    throw new Error('BYOK_GRID_MARKETING_DOMAIN must be a valid hostname.');
  }
  return domain;
}
