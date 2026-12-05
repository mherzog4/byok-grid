import { describe, expect, it } from 'vitest';
import fixtureJson from '../../../examples/templates/byok-gtm/template.json';
import {
  MAXIMUM_TEMPLATE_ROWS_PER_TABLE,
  MAXIMUM_TEMPLATE_TABLES,
  templateBundleSchema,
} from './template-policy';

const fixture: unknown = fixtureJson;

function cloneFixture(): unknown {
  return JSON.parse(JSON.stringify(fixture)) as unknown;
}

function parsedFixture() {
  return templateBundleSchema.parse(cloneFixture());
}

describe('template bundle policy', () => {
  it('accepts the committed provider-neutral BYOK GTM template', () => {
    const bundle = parsedFixture();
    const sourceTable = bundle.tables.find(
      (table) => table.name === 'GTM Sample Companies'
    );

    expect(bundle).toMatchObject({
      kind: 'byok-grid.template',
      name: 'BYOK GTM company qualification',
      schemaVersion: 1,
      version: '1.0.0',
    });
    expect(bundle.requirements.connectors).toEqual([
      expect.objectContaining({
        actionId: 'domain_search',
        connectorId: 'hunter',
        connectorVersion: '1.1.0',
      }),
      expect.objectContaining({
        actionId: 'generate_text',
        connectorId: 'openai',
      }),
    ]);
    expect(sourceTable?.rows?.dataClass).toBe('synthetic');
    expect(sourceTable?.rows?.values).toHaveLength(4);
    expect(
      sourceTable?.rows?.values
        .flatMap((row) => Object.values(row.values))
        .flatMap((value) =>
          value.type === 'text' && value.value.endsWith('.example')
            ? [value.value]
            : []
        )
        .sort()
    ).toEqual([
      'copperline.example',
      'juniper-street.example',
      'northstar.example',
      'open-harbor.example',
    ]);

    const connectorColumns = sourceTable?.columns.filter(
      (column) => column.kind === 'connector'
    );
    expect(connectorColumns).toHaveLength(2);
    expect(connectorColumns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          inputBindings: expect.objectContaining({
            limit: { kind: 'literal', value: 1 },
          }),
        }),
        expect.objectContaining({
          inputBindings: expect.objectContaining({
            max_output_tokens: { kind: 'literal', value: 32 },
          }),
        }),
      ])
    );

    const graph = bundle.workflows[0]?.graph;
    expect(graph?.nodes.map((node) => node.kind)).toEqual([
      'trigger.table_rows',
      'action.enrich_column',
      'action.enrich_column',
      'logic.filter',
      'destination.write_table',
      'destination.write_table',
    ]);
    expect(
      graph?.edges.map(
        (edge) =>
          `${graph.nodes.find((node) => node.id === edge.sourceNodeId)?.name}.${edge.sourceHandle} → ${graph.nodes.find((node) => node.id === edge.targetNodeId)?.name}.${edge.targetHandle}`
      )
    ).toEqual([
      'Table rows.rows → Enrich company with Hunter.rows',
      'Enrich company with Hunter.rows → Qualify with OpenAI.rows',
      'Qualify with OpenAI.rows → Filter Qualification normalized = MATCH.rows',
      'Filter Qualification normalized = MATCH.matched → Write GTM Matched Companies.rows',
      'Filter Qualification normalized = MATCH.rejected → Write GTM Rejected Companies.rows',
    ]);
  });

  it('rejects unknown fields and forbidden secret-bearing shapes', () => {
    const unknownField = cloneFixture() as Record<string, unknown>;
    unknownField.extra = true;
    expect(() => templateBundleSchema.parse(unknownField)).toThrow();

    const credential = cloneFixture() as {
      tables: Array<{
        columns: Array<Record<string, unknown>>;
      }>;
    };
    credential.tables[0]!.columns[4]!.credentialId =
      '00000000-0000-4000-8000-000000000999';
    expect(() => templateBundleSchema.parse(credential)).toThrow();

    const nestedSecret = cloneFixture() as {
      tables: Array<{
        columns: Array<{
          inputBindings?: Record<string, { kind: string; value?: unknown }>;
        }>;
      }>;
    };
    nestedSecret.tables[0]!.columns[4]!.inputBindings!.limit = {
      kind: 'literal',
      value: { authorization: 'Bearer TEMPLATE_SECRET_SENTINEL_84' },
    };
    expect(() => templateBundleSchema.parse(nestedSecret)).toThrow(
      /forbidden template content/i
    );

    for (const key of [
      'accessToken',
      'apiSecret',
      'authToken',
      'clientSecret',
      'password',
      'privateKey',
      'secret',
      'secretAccessKey',
      'sessionToken',
    ]) {
      const secretLiteral = cloneFixture() as {
        tables: Array<{
          columns: Array<{
            inputBindings?: Record<string, { kind: string; value?: unknown }>;
          }>;
        }>;
      };
      secretLiteral.tables[0]!.columns[4]!.inputBindings!.limit = {
        kind: 'literal',
        value: { [key]: 'TEMPLATE_SECRET_SENTINEL_84' },
      };
      expect(() => templateBundleSchema.parse(secretLiteral)).toThrow(
        /forbidden template content/i
      );
    }
  });

  it('requires every included row section to be synthetic', () => {
    const bundle = cloneFixture() as {
      tables: Array<{ rows?: { dataClass?: string } }>;
    };
    delete bundle.tables[0]!.rows!.dataClass;

    expect(() => templateBundleSchema.parse(bundle)).toThrow();
  });

  it('rejects references outside the bundle and authenticated endpoint URLs', () => {
    const missingColumn = cloneFixture() as {
      views: Array<{ filterTree: { children: Array<{ columnId: string }> } }>;
    };
    missingColumn.views[0]!.filterTree.children[0]!.columnId =
      '00000000-0000-4000-8000-000000000999';
    expect(() => templateBundleSchema.parse(missingColumn)).toThrow(
      /bundle-local column/i
    );

    const authenticatedUrl = cloneFixture() as {
      tables: Array<{
        columns: Array<{
          inputBindings?: Record<string, { kind: string; value?: unknown }>;
        }>;
      }>;
    };
    authenticatedUrl.tables[0]!.columns[4]!.inputBindings!.limit = {
      kind: 'literal',
      value: 'https://user:password@example.com/hook',
    };
    expect(() => templateBundleSchema.parse(authenticatedUrl)).toThrow(
      /credentials/i
    );

    const credentialQueryUrl = cloneFixture() as {
      tables: Array<{
        columns: Array<{
          inputBindings?: Record<string, { kind: string; value?: unknown }>;
        }>;
      }>;
    };
    credentialQueryUrl.tables[0]!.columns[4]!.inputBindings!.limit = {
      kind: 'literal',
      value: 'https://example.test/hook?api_key=TEMPLATE_SECRET_SENTINEL_84',
    };
    expect(() => templateBundleSchema.parse(credentialQueryUrl)).toThrow(
      /credentials/i
    );
  });

  it('applies practical bundle limits', () => {
    const tooManyTables = cloneFixture() as {
      tables: unknown[];
    };
    tooManyTables.tables = Array.from(
      { length: MAXIMUM_TEMPLATE_TABLES + 1 },
      () => tooManyTables.tables[0]
    );
    expect(() => templateBundleSchema.parse(tooManyTables)).toThrow();

    const tooManyRows = cloneFixture() as {
      tables: Array<{ rows?: { values: unknown[] } }>;
    };
    tooManyRows.tables[0]!.rows!.values = Array.from(
      { length: MAXIMUM_TEMPLATE_ROWS_PER_TABLE + 1 },
      () => tooManyRows.tables[0]!.rows!.values[0]
    );
    expect(() => templateBundleSchema.parse(tooManyRows)).toThrow();
  });
});
