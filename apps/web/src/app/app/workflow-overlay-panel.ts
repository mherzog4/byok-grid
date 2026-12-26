import { createElement, type CSSProperties, type ReactElement } from 'react';
import {
  workflowRouteReasonText,
  type WorkflowCanvasEdgeData,
} from './workflow-editor-model';

/** Renders visible branch meaning, execution state, diagnostics, and row links. */
export function WorkflowOverlayPanel({
  data,
  style,
}: {
  data: WorkflowCanvasEdgeData;
  style?: CSSProperties;
}): ReactElement {
  const children: ReactElement[] = [
    createElement('strong', { key: 'branch' }, data.branchLabel),
  ];
  if (data.overlay) {
    children.push(
      createElement(
        'span',
        { className: 'workflow-edge-overlay', key: 'overlay' },
        `${data.overlay.status} · ${data.overlay.rowCount === null ? 'row count unknown' : `${data.overlay.rowCount} rows`} · attempt ${data.overlay.attempt}`
      ),
      createElement(
        'span',
        { key: 'reason' },
        data.overlay.note ?? workflowRouteReasonText(data.overlay.reason)
      )
    );
    if (data.overlay.errorMessage) {
      children.push(
        createElement('span', { key: 'error' }, data.overlay.errorMessage)
      );
    }
  }
  for (const diagnostic of data.diagnostics) {
    children.push(
      createElement(
        'span',
        {
          className: 'workflow-edge-diagnostic',
          key: `${diagnostic.code}:${diagnostic.message}`,
        },
        `${diagnostic.severity}: ${diagnostic.message}`
      )
    );
  }
  if (data.overlay?.rowLinks.length || data.overlay?.completeRowsLink) {
    children.push(
      createElement(
        'span',
        { className: 'workflow-edge-row-links', key: 'rows' },
        [
          ...(data.overlay?.rowLinks ?? []),
          ...(data.overlay?.completeRowsLink
            ? [data.overlay.completeRowsLink]
            : []),
        ].map((rowLink) =>
          createElement(
            'a',
            { href: rowLink.href, key: rowLink.href },
            rowLink.label
          )
        )
      )
    );
  }
  return createElement(
    'div',
    {
      className: 'workflow-edge-label nodrag nopan',
      'data-status': data.overlay?.status,
      'data-tone': data.branchTone,
      style,
    },
    children
  );
}
