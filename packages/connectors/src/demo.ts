import {
  CONNECTOR_PROTOCOL_VERSION,
  ConnectorError,
  defineConnector,
  type ConnectorAction,
} from '@byok-table/connector-sdk';
import { createHash } from 'node:crypto';
import { z } from 'zod';

/**
 * Keyless demo connector for the first minute: deterministic fake company
 * data from a domain, with no network call and no credential. It lets a new
 * user see run status, previews, history, and evaluations before adding a key.
 */
const inputSchema = z.strictObject({
  domain: z.string().trim().min(1).max(253),
});
const outputSchema = z.strictObject({
  company: z.strictObject({
    domain: z.string(),
    employees: z.number().int(),
    industry: z.string(),
    name: z.string(),
    segment: z.enum(['B2B', 'B2C']),
  }),
  demo: z.literal(true),
});

const industries = [
  'Software',
  'Retail',
  'Logistics',
  'Healthcare',
  'Finance',
  'Media',
];

const lookupAction: ConnectorAction<
  z.infer<typeof inputSchema>,
  z.infer<typeof outputSchema>,
  null
> = {
  cellOutput: { valueType: 'json' },
  description:
    'Fake, deterministic company data for a domain. No network, no key, no cost.',
  // ponytail: never contacted; the fixed-host policy only satisfies the manifest contract.
  hostPolicy: { hosts: ['demo.byok-grid.invalid'], kind: 'fixed' },
  inputFields: [
    {
      description: 'A text cell with a company domain, such as acme.com.',
      key: 'domain',
      label: 'Domain column',
      required: true,
      source: 'column',
    },
  ],
  inputSchema,
  name: 'Demo company lookup',
  outputSchema,
  async execute({ input }) {
    const domain = input.domain
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]!;
    if (!domain.includes('.')) {
      throw new ConnectorError(
        'invalid_input',
        'The demo needs a domain such as acme.com.',
        false
      );
    }
    const digest = createHash('sha256').update(domain).digest();
    const base = domain.split('.')[0]!;
    return {
      company: {
        domain,
        employees: 10 + (digest.readUInt32BE(0) % 5_000),
        industry: industries[digest[4]! % industries.length]!,
        name: base.charAt(0).toUpperCase() + base.slice(1),
        segment: digest[5]! % 3 === 0 ? 'B2C' : 'B2B',
      },
      demo: true,
    };
  },
};

export const demoConnector = defineConnector({
  actions: { company_lookup: lookupAction },
  category: 'data',
  credentialName: 'No credential',
  credentialRequired: false,
  credentialSchema: z.null(),
  description:
    'Try enrichment in one minute: fake company data, no key, no network.',
  displayName: 'Demo data',
  documentationUrl:
    'https://github.com/mherzog4/byok-grid/blob/main/docs/AGENTS_AND_CLI.md',
  id: 'demo',
  protocolVersion: CONNECTOR_PROTOCOL_VERSION,
  version: '1.0.0',
});
