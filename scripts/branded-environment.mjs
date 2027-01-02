const CURRENT_PREFIX = 'BYOK_TABLE_';
const LEGACY_PREFIX = 'BYOK_GRID_';
const MASTER_KEY_SUFFIXES = [
  'MASTER_KEY',
  'MASTER_KEY_ID',
  'ADDITIONAL_MASTER_KEYS',
];

function nonempty(value) {
  return value === undefined || value === '' ? undefined : value;
}

function masterKeySetUsesCurrentNames(environment) {
  return MASTER_KEY_SUFFIXES.some((suffix) =>
    Boolean(nonempty(environment[`${CURRENT_PREFIX}${suffix}`]))
  );
}

export function readBrandedEnvironmentValue(environment, suffix) {
  if (MASTER_KEY_SUFFIXES.includes(suffix)) {
    return readMasterKeyEnvironment(environment)[suffix];
  }
  return (
    nonempty(environment[`${CURRENT_PREFIX}${suffix}`]) ??
    nonempty(environment[`${LEGACY_PREFIX}${suffix}`])
  );
}

export function readMasterKeyEnvironment(environment) {
  const sourcePrefix = masterKeySetUsesCurrentNames(environment)
    ? CURRENT_PREFIX
    : LEGACY_PREFIX;
  const fallbackPrefix =
    sourcePrefix === CURRENT_PREFIX ? LEGACY_PREFIX : CURRENT_PREFIX;
  const read = (suffix) =>
    nonempty(environment[`${sourcePrefix}${suffix}`]) ??
    nonempty(environment[`${fallbackPrefix}${suffix}`]);
  return {
    ADDITIONAL_MASTER_KEYS: read('ADDITIONAL_MASTER_KEYS'),
    MASTER_KEY: read('MASTER_KEY'),
    MASTER_KEY_ID: read('MASTER_KEY_ID'),
  };
}

export function requiredBrandedEnvironment(environment, suffix) {
  const value = readBrandedEnvironmentValue(environment, suffix);
  if (!value) {
    throw new Error(`BYOK_TABLE_${suffix} or BYOK_GRID_${suffix} is required.`);
  }
  return value;
}
