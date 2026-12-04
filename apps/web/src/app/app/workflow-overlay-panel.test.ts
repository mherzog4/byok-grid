import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkflowOverlayPanel } from './workflow-overlay-panel';

const rowHref =
  '/app?row=00000000-0000-4000-8000-000000000021&table=00000000-0000-4000-8000-000000000011&workspace=workspace-1';

describe('workflow overlay accessibility', () => {
  it('renders branch, status, count, attempt, safe error, and row link as text', () => {
    const html = renderToStaticMarkup(
      createElement(WorkflowOverlayPanel, {
        data: {
          accessibleDescription: 'Qualified? matched branch to Send matched.',
          branchLabel: 'Matched',
          branchTone: 'positive',
          diagnostics: [],
          overlay: {
            active: true,
            attempt: 2,
            errorMessage: 'Provider request failed safely.',
            reason: 'selected',
            rowCount: 3,
            rowLinks: [{ href: rowHref, label: 'Open row 1' }],
            status: 'failed',
          },
        },
      })
    );

    expect(html).toContain('Matched');
    expect(html).toContain('failed · 3 rows · attempt 2');
    expect(html).toContain('Selected rows used this route.');
    expect(html).toContain('Provider request failed safely.');
    expect(html).toContain('Open row 1');
    expect(html).toContain(rowHref.replaceAll('&', '&amp;'));
  });
});
