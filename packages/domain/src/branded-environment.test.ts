import { describe, expect, it } from 'vitest';
import {
  readBrandedEnvironmentValue,
  readMasterKeyEnvironment,
  withBrandedEnvironment,
} from './branded-environment';

describe('branded environment compatibility', () => {
  it('prefers BYOK_TABLE_* values and falls back to legacy names', () => {
    expect(
      readBrandedEnvironmentValue(
        {
          BYOK_GRID_PUBLIC_URL: 'https://legacy.example',
          BYOK_TABLE_PUBLIC_URL: 'https://current.example',
        },
        'PUBLIC_URL'
      )
    ).toBe('https://current.example');

    expect(
      readBrandedEnvironmentValue(
        { BYOK_GRID_PUBLIC_URL: 'https://legacy.example' },
        'PUBLIC_URL'
      )
    ).toBe('https://legacy.example');
  });

  it('treats an empty new value as absent so it cannot mask a legacy key', () => {
    expect(
      readBrandedEnvironmentValue(
        {
          BYOK_GRID_MASTER_KEY: 'legacy-key',
          BYOK_TABLE_MASTER_KEY: '',
        },
        'MASTER_KEY'
      )
    ).toBe('legacy-key');
  });

  it('keeps the master-key set together when only legacy names are present', () => {
    expect(
      readMasterKeyEnvironment({
        BYOK_GRID_ADDITIONAL_MASTER_KEYS: '{"old":"abc"}',
        BYOK_GRID_MASTER_KEY: 'legacy-key',
        BYOK_GRID_MASTER_KEY_ID: 'legacy-v1',
        BYOK_TABLE_MASTER_KEY: '',
        BYOK_TABLE_MASTER_KEY_ID: '',
      })
    ).toEqual({
      ADDITIONAL_MASTER_KEYS: '{"old":"abc"}',
      MASTER_KEY: 'legacy-key',
      MASTER_KEY_ID: 'legacy-v1',
    });
  });

  it('normalizes aliases onto BYOK_TABLE_* for schema parsers', () => {
    expect(
      withBrandedEnvironment({
        BYOK_GRID_DATABASE_MODE: 'local',
        BYOK_GRID_MASTER_KEY: 'legacy-key',
        BYOK_GRID_MASTER_KEY_ID: 'legacy-v1',
      })
    ).toMatchObject({
      BYOK_TABLE_DATABASE_MODE: 'local',
      BYOK_TABLE_MASTER_KEY: 'legacy-key',
      BYOK_TABLE_MASTER_KEY_ID: 'legacy-v1',
    });
  });
});
