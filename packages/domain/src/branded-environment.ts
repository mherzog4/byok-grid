const CURRENT_PREFIX = 'BYOK_TABLE_';
const LEGACY_PREFIX = 'BYOK_GRID_';

const MASTER_KEY_SUFFIXES = [
  'MASTER_KEY',
  'MASTER_KEY_ID',
  'ADDITIONAL_MASTER_KEYS',
] as const;

export type BrandedEnvironment = Record<string, string | undefined>;

function nonempty(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

function currentName(suffix: string): string {
  return `${CURRENT_PREFIX}${suffix}`;
}

function legacyName(suffix: string): string {
  return `${LEGACY_PREFIX}${suffix}`;
}

function collectSuffixes(environment: BrandedEnvironment): Set<string> {
  const suffixes = new Set<string>();
  for (const key of Object.keys(environment)) {
    if (key.startsWith(CURRENT_PREFIX)) {
      suffixes.add(key.slice(CURRENT_PREFIX.length));
    } else if (key.startsWith(LEGACY_PREFIX)) {
      suffixes.add(key.slice(LEGACY_PREFIX.length));
    }
  }
  for (const suffix of MASTER_KEY_SUFFIXES) suffixes.add(suffix);
  return suffixes;
}

function masterKeySetUsesCurrentNames(
  environment: BrandedEnvironment
): boolean {
  return MASTER_KEY_SUFFIXES.some((suffix) =>
    Boolean(nonempty(environment[currentName(suffix)]))
  );
}

/**
 * Read a branded configuration value, preferring BYOK_TABLE_* and falling back
 * to BYOK_GRID_* when the new name is absent or empty.
 */
export function readBrandedEnvironmentValue(
  environment: BrandedEnvironment,
  suffix: string
): string | undefined {
  if ((MASTER_KEY_SUFFIXES as readonly string[]).includes(suffix)) {
    return readMasterKeyEnvironment(environment)[
      suffix as (typeof MASTER_KEY_SUFFIXES)[number]
    ];
  }
  return (
    nonempty(environment[currentName(suffix)]) ??
    nonempty(environment[legacyName(suffix)])
  );
}

export function readMasterKeyEnvironment(environment: BrandedEnvironment): {
  ADDITIONAL_MASTER_KEYS: string | undefined;
  MASTER_KEY: string | undefined;
  MASTER_KEY_ID: string | undefined;
} {
  const sourcePrefix = masterKeySetUsesCurrentNames(environment)
    ? CURRENT_PREFIX
    : LEGACY_PREFIX;
  const fallbackPrefix =
    sourcePrefix === CURRENT_PREFIX ? LEGACY_PREFIX : CURRENT_PREFIX;

  const read = (suffix: (typeof MASTER_KEY_SUFFIXES)[number]) =>
    nonempty(environment[`${sourcePrefix}${suffix}`]) ??
    nonempty(environment[`${fallbackPrefix}${suffix}`]);

  return {
    ADDITIONAL_MASTER_KEYS: read('ADDITIONAL_MASTER_KEYS'),
    MASTER_KEY: read('MASTER_KEY'),
    MASTER_KEY_ID: read('MASTER_KEY_ID'),
  };
}

/**
 * Copy branded configuration onto BYOK_TABLE_* keys so schema parsers can
 * require the new names while still accepting legacy deployments.
 */
export function withBrandedEnvironment<T extends BrandedEnvironment>(
  environment: T
): T & BrandedEnvironment {
  const next: BrandedEnvironment = { ...environment };
  const masterKeys = readMasterKeyEnvironment(environment);

  for (const suffix of collectSuffixes(environment)) {
    const value = (MASTER_KEY_SUFFIXES as readonly string[]).includes(suffix)
      ? masterKeys[suffix as (typeof MASTER_KEY_SUFFIXES)[number]]
      : readBrandedEnvironmentValue(environment, suffix);
    if (value !== undefined) {
      next[currentName(suffix)] = value;
    } else if (next[currentName(suffix)] === '') {
      delete next[currentName(suffix)];
    }
  }

  return next as T & BrandedEnvironment;
}
