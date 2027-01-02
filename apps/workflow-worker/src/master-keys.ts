import { parseMasterKeyRing } from '@byok-table/security';
import { workflowWorkerConfig } from './config';

export const workflowMasterKeys = parseMasterKeyRing(
  workflowWorkerConfig.BYOK_TABLE_MASTER_KEY_ID,
  workflowWorkerConfig.BYOK_TABLE_MASTER_KEY,
  workflowWorkerConfig.BYOK_TABLE_ADDITIONAL_MASTER_KEYS
);
