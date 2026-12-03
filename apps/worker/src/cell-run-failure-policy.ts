import { ConnectorError } from '@byok-grid/connectors';
import { ConnectorRevokedError } from '@byok-grid/db/postgres';
import { z } from 'zod';

export interface CellRunFailure {
  code: string;
  message: string;
  outcome:
    | 'provider_unavailable'
    | 'retryable_failure'
    | 'terminal_failure'
    | 'unknown';
  retryable: boolean;
}

export function classifyCellRunFailure(error: unknown): CellRunFailure {
  if (error instanceof ConnectorRevokedError) {
    return {
      code: 'connector_revoked',
      message: error.message,
      outcome: 'terminal_failure',
      retryable: false,
    };
  }
  if (error instanceof ConnectorError) {
    return {
      code: error.code,
      message: error.message,
      outcome:
        error.code === 'unknown'
          ? 'unknown'
          : error.code === 'upstream' && error.retryable
            ? 'provider_unavailable'
            : error.retryable
              ? 'retryable_failure'
              : 'terminal_failure',
      retryable: error.retryable,
    };
  }
  if (error instanceof z.ZodError) {
    return {
      code: 'invalid_input',
      message: 'The connector input or credential is invalid.',
      outcome: 'terminal_failure',
      retryable: false,
    };
  }
  return {
    code: 'internal',
    message: 'The connector run failed unexpectedly.',
    outcome: 'unknown',
    retryable: false,
  };
}
