import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkflowSyntheticFixtureEditor } from './workflow-synthetic-fixture-editor';

const nodeId = '00000000-0000-4000-8000-000000000002';
const rowId = '00000000-0000-4000-8000-000000000201';

describe('workflow synthetic fixture accessibility', () => {
  it('labels the configured output, exposes validation errors, and provides clear control', () => {
    const html = renderToStaticMarkup(
      createElement(WorkflowSyntheticFixtureEditor, {
        drafts: {
          [`${nodeId}:${rowId}`]: {
            draft: '{"company":',
            nodeId,
            rowId,
            valueType: 'json',
          },
        },
        errors: { [`${nodeId}:${rowId}`]: 'Enter valid JSON.' },
        nodes: [
          {
            columnName: 'Company profile',
            id: nodeId,
            name: 'Enrich company',
            valueType: 'json',
          },
        ],
        onChange: () => undefined,
        onClear: () => undefined,
        rows: [{ id: rowId, label: 'Row 1 · 00000000' }],
      })
    );

    expect(html).toContain('Synthetic enrichment outputs');
    expect(html).toContain('Enrich company → Company profile');
    expect(html).toContain('Row 1 · 00000000 output');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Enter valid JSON.');
    expect(html).toContain(
      'aria-label="Clear synthetic output for Enrich company, Row 1 · 00000000"'
    );
    expect(html).toContain(
      'Transient only. Providers and network calls are not used.'
    );
  });
});
