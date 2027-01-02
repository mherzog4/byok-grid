import {
  ConnectorError,
  OpenAIProviderUnavailableError,
  VerifiedSandboxConnectorError,
  type VerifiedSandboxConnectorIdentity,
} from '@byok-table/connectors';
import { ConnectorRevokedError } from '@byok-table/db/postgres';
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
  verifiedCommunityIdentity: VerifiedSandboxConnectorIdentity | null;
}

export function classifyCellRunFailure(error: unknown): CellRunFailure {
  if (error instanceof ConnectorRevokedError) {
    return {
      code: 'connector_revoked',
      message: error.message,
      outcome: 'terminal_failure',
      retryable: false,
      verifiedCommunityIdentity: null,
    };
  }
  if (error instanceof ConnectorError) {
    return {
      code: error.code,
      message: error.message,
      outcome:
        error.code === 'unknown'
          ? 'unknown'
          : error instanceof OpenAIProviderUnavailableError ||
              (error.code === 'upstream' && error.retryable)
            ? 'provider_unavailable'
            : error.retryable
              ? 'retryable_failure'
              : 'terminal_failure',
      retryable: error.retryable,
      verifiedCommunityIdentity:
        error instanceof VerifiedSandboxConnectorError
          ? error.verifiedIdentity
          : null,
    };
  }
  if (error instanceof z.ZodError) {
    return {
      code: 'invalid_input',
      message: 'The connector input or credential is invalid.',
      outcome: 'terminal_failure',
      retryable: false,
      verifiedCommunityIdentity: null,
    };
  }
  return {
    code: 'internal',
    message: 'The connector run failed unexpectedly.',
    outcome: 'unknown',
    retryable: false,
    verifiedCommunityIdentity: null,
  };
}
