import { describe, expect, it } from 'vitest';
import {
  activeTemplateCredentials,
  BYOK_GTM_TEMPLATE_CARD,
  byokGtmReadinessAllowsInstall,
} from '../../lib/template-api';

describe('BYOK GTM workflow template card model', () => {
  it('keeps the provider and outbound boundary explicit', () => {
    expect(BYOK_GTM_TEMPLATE_CARD).toMatchObject({
      description:
        '4 synthetic companies · Hunter + OpenAI · no outbound delivery',
      requirements: [
        {
          actionId: 'domain_search',
          connectorId: 'hunter',
          connectorVersion: '1.2.0',
        },
        {
          actionId: 'generate_text',
          connectorId: 'openai',
          connectorVersion: '1.1.0',
        },
      ],
      title: 'BYOK GTM company qualification',
    });
    expect(BYOK_GTM_TEMPLATE_CARD.boundary).toEqual([
      'Base run: 4 Hunter requests and 4 OpenAI requests.',
      'Worst case: 12 Hunter attempts; OpenAI failures are terminal, so 4 OpenAI attempts.',
      'OpenAI max output: 32 tokens each · 128 total.',
      'Outbound delivery is disabled. Explicit confirmation is required before adding a webhook or HubSpot.',
    ]);
  });

  it('allows install only with issue #83 readiness and active credentials', () => {
    const credentials = [
      credential('hunter-active', 'hunter', 'Hunter primary', null),
      credential(
        'hunter-revoked',
        'hunter',
        'Hunter revoked',
        new Date('2030-01-02T00:00:00.000Z')
      ),
    ];

    expect(activeTemplateCredentials(credentials, 'hunter')).toEqual([
      credentials[0],
    ]);
    expect(
      byokGtmReadinessAllowsInstall([
        {
          actionId: 'domain_search',
          connectorId: 'hunter',
          ready: true,
          reasons: [],
        },
        {
          actionId: 'generate_text',
          connectorId: 'openai',
          ready: false,
          reasons: ['worker_unavailable'],
        },
      ])
    ).toBe(false);
    expect(
      byokGtmReadinessAllowsInstall([
        {
          actionId: 'domain_search',
          connectorId: 'hunter',
          ready: true,
          reasons: [],
        },
        {
          actionId: 'generate_text',
          connectorId: 'openai',
          ready: true,
          reasons: [],
        },
      ])
    ).toBe(true);
  });
});

function credential(
  id: string,
  connectorId: string,
  name: string,
  revokedAt: Date | null
) {
  return {
    connectorId,
    createdAt: new Date('2030-01-01T00:00:00.000Z'),
    id,
    lastUsedAt: null,
    name,
    revokedAt,
  };
}
