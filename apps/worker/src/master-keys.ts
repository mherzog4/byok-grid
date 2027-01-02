import { parseMasterKeyRing } from '@byok-table/security';
import { config } from './config';

export const workerMasterKeys = parseMasterKeyRing(
  config.BYOK_TABLE_MASTER_KEY_ID,
  config.BYOK_TABLE_MASTER_KEY,
  config.BYOK_TABLE_ADDITIONAL_MASTER_KEYS
);
