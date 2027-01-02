import {
  ConnectorError,
  OpenAIProviderUnavailableError,
  VerifiedSandboxConnectorError,
} from '@byok-table/connectors';
import { ConnectorRevokedError } from '@byok-table/db/postgres';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { classifyCellRunFailure } from './cell-run-failure-policy';

describe('cell run failure policy', () => {
  it('makes an emergency connector revocation terminal and visible', () => {
    expect(
      classifyCellRunFailure(
        new ConnectorRevokedError('community_lookup@1.2.3 is revoked.')
      )
    ).toEqual({
      code: 'connector_revoked',
      message: 'community_lookup@1.2.3 is revoked.',
      outcome: 'terminal_failure',
      retryable: false,
      verifiedCommunityIdentity: null,
    });
  });

  it('preserves connector retry decisions and hides unknown internals', () => {
    expect(
      classifyCellRunFailure(
        new ConnectorError('transient', 'Provider unavailable.', true)
      )
    ).toEqual({
      code: 'transient',
      message: 'Provider unavailable.',
      outcome: 'retryable_failure',
      retryable: true,
      verifiedCommunityIdentity: null,
    });
    expect(
      classifyCellRunFailure(
        new ConnectorError('upstream', 'Malformed output.', false)
      )
    ).toMatchObject({ outcome: 'terminal_failure', retryable: false });
    expect(
      classifyCellRunFailure(new OpenAIProviderUnavailableError(503))
    ).toMatchObject({ outcome: 'provider_unavailable', retryable: false });
    expect(
      classifyCellRunFailure(
        new ConnectorError('unknown', 'Write outcome unknown.', false)
      )
    ).toMatchObject({ outcome: 'unknown', retryable: false });
    expect(classifyCellRunFailure(new Error('secret detail'))).toEqual({
      code: 'internal',
      message: 'The connector run failed unexpectedly.',
      outcome: 'unknown',
      retryable: false,
      verifiedCommunityIdentity: null,
    });
  });

  it('retains authenticated community identity without guest messages', () => {
    const identity = {
      artifactSha256: 'a'.repeat(64),
      publisherKeyIds: ['publisher-a'],
      registrySha256: 'b'.repeat(64),
    };
    expect(
      classifyCellRunFailure(
        new VerifiedSandboxConnectorError(
          new ConnectorError('upstream', 'Sanitized failure.', false),
          identity
        )
      )
    ).toMatchObject({
      message: 'Sanitized failure.',
      verifiedCommunityIdentity: identity,
    });
  });

  it('makes invalid durable inputs terminal', () => {
    const error = z.string().safeParse(1).error;
    expect(classifyCellRunFailure(error)).toMatchObject({
      code: 'invalid_input',
      outcome: 'terminal_failure',
      retryable: false,
    });
  });
});
