import { builtInConnectorCapabilities } from '../packages/connectors/src/index';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format } from 'prettier';

void main();

async function main(): Promise<void> {
  const catalogPath = resolve(
    import.meta.dirname,
    '../packages/connectors/catalog/built-in-capabilities.json'
  );
  const expected = await format(
    JSON.stringify(sortJson(builtInConnectorCapabilities)),
    { parser: 'json' }
  );
  const mode = process.argv[2];

  if (mode === 'generate') {
    writeFileSync(catalogPath, expected);
  } else if (mode === 'check') {
    if (readFileSync(catalogPath, 'utf8') !== expected) {
      throw new Error(
        'The built-in connector capability catalog is stale. Run npm run connector:catalog:generate.'
      );
    }
  } else {
    throw new TypeError('Use connector-catalog.ts with generate or check.');
  }
}

type SortedJson =
  | boolean
  | null
  | number
  | string
  | SortedJson[]
  | { [key: string]: SortedJson };

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sortJson(value: unknown): SortedJson {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => compareStrings(left, right))
        .map(([key, item]) => [key, sortJson(item)])
    );
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return value;
  }
  throw new TypeError('The connector catalog contains a non-JSON value.');
}
