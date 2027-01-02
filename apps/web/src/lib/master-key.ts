import { readMasterKeyEnvironment } from '@byok-table/domain';
import { parseMasterKeyRing } from '@byok-table/security';

let cachedMasterKeys: ReturnType<typeof parseMasterKeyRing> | undefined;

export function getDeploymentMasterKeys() {
  if (cachedMasterKeys) return cachedMasterKeys;

  const masterKeys = readMasterKeyEnvironment(process.env);
  const id = masterKeys.MASTER_KEY_ID;
  const encoded = masterKeys.MASTER_KEY;
  if (!id || !encoded) {
    throw new Error(
      'BYOK_TABLE_MASTER_KEY_ID and BYOK_TABLE_MASTER_KEY are required to store credentials. Legacy BYOK_GRID_* names are still accepted.'
    );
  }
  cachedMasterKeys = parseMasterKeyRing(
    id,
    encoded,
    masterKeys.ADDITIONAL_MASTER_KEYS
  );
  return cachedMasterKeys;
}
