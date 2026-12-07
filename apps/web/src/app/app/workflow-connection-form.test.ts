import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { workflowDraftToCanvas } from './workflow-editor-model';
import { WorkflowConnectionForm } from './workflow-connection-form';

it('provides labeled native controls for keyboard route connection', () => {
  const canvas = workflowDraftToCanvas({
    edges: [],
    nodes: [
      {
        configuration: {
          searchQuery: null,
          tableId: '00000000-0000-4000-8000-000000000011',
          viewId: null,
        },
        id: '00000000-0000-4000-8000-000000000001',
        kind: 'trigger.table_rows',
        name: 'Rows',
        position: { x: 0, y: 0 },
      },
      {
        configuration: {
          filterTree: { children: [], combinator: 'and' },
        },
        id: '00000000-0000-4000-8000-000000000002',
        kind: 'logic.filter',
        name: 'Qualified?',
        position: { x: 300, y: 0 },
      },
    ],
    schemaVersion: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
  });

  const html = renderToStaticMarkup(
    createElement(WorkflowConnectionForm, {
      edges: canvas.edges,
      nodes: canvas.nodes,
      onConnect: () => undefined,
    })
  );

  expect(html).toContain('Connect route with keyboard');
  expect(html).toContain('From output');
  expect(html).toContain('To input');
  expect(html).toContain('Rows: Rows');
  expect(html).toContain('Qualified?: Rows');
  expect(html).toContain(
    '<button disabled="" type="button">Connect route</button>'
  );
});
