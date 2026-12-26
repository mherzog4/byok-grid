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

  it('renders an omitted simulation trigger reason as accessible text', () => {
    const note =
      'Sample rows were not loaded because the 20-row simulation budget was exhausted.';
    const html = renderToStaticMarkup(
      createElement(WorkflowOverlayPanel, {
        data: {
          accessibleDescription: `Rows rows branch to Send. ${note}`,
          branchLabel: 'Rows',
          branchTone: 'neutral',
          diagnostics: [],
          overlay: {
            active: false,
            attempt: 0,
            note,
            reason: 'indeterminate',
            rowCount: null,
            rowLinks: [],
            status: 'indeterminate',
          },
        },
      })
    );

    expect(html).toContain('data-status="indeterminate"');
    expect(html).toContain(note);
    expect(html).not.toContain('No rows matched this route.');
  });

  it('renders an unavailable durable summary as unknown instead of zero or no-match', () => {
    const html = renderToStaticMarkup(
      createElement(WorkflowOverlayPanel, {
        data: {
          accessibleDescription: 'Rows rows branch to Qualified?.',
          branchLabel: 'Rows',
          branchTone: 'neutral',
          diagnostics: [],
          overlay: {
            active: false,
            attempt: 1,
            note: 'Durable output summary is unavailable.',
            reason: 'indeterminate',
            rowCount: null,
            rowLinks: [],
            status: 'unknown',
          },
        },
      })
    );

    expect(html).toContain('data-status="unknown"');
    expect(html).toContain('unknown · row count unknown · attempt 1');
    expect(html).toContain('Durable output summary is unavailable.');
    expect(html).not.toContain('No rows matched this route.');
  });

  it('renders pending durable routes with explicit status and reason text', () => {
    const html = renderToStaticMarkup(
      createElement(WorkflowOverlayPanel, {
        data: {
          accessibleDescription: 'Rows rows branch to Qualified?.',
          branchLabel: 'Rows',
          branchTone: 'neutral',
          diagnostics: [],
          overlay: {
            active: false,
            attempt: 0,
            reason: 'pending',
            rowCount: 0,
            rowLinks: [],
            status: 'pending',
          },
        },
      })
    );

    expect(html).toContain('data-status="pending"');
    expect(html).toContain('pending · 0 rows · attempt 0');
    expect(html).toContain(
      'This route is pending while the source step is not terminal.'
    );
  });
});
