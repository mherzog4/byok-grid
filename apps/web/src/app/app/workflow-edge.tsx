'use client';

import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import type { WorkflowCanvasEdge } from './workflow-editor-model';
import { WorkflowOverlayPanel } from './workflow-overlay-panel';

/** Renders a named workflow route with visible validation and run details. */
export function WorkflowEdgeView({
  data,
  id,
  markerEnd,
  markerStart,
  sourcePosition,
  sourceX,
  sourceY,
  style,
  targetPosition,
  targetX,
  targetY,
}: EdgeProps<WorkflowCanvasEdge>) {
  if (!data) return null;
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourcePosition,
    sourceX,
    sourceY,
    targetPosition,
    targetX,
    targetY,
  });
  const invalid = data.diagnostics.some(
    (diagnostic) => diagnostic.severity === 'error'
  );
  return (
    <>
      <BaseEdge
        id={id}
        {...(markerEnd ? { markerEnd } : {})}
        {...(markerStart ? { markerStart } : {})}
        path={edgePath}
        style={{
          ...style,
          stroke: invalid ? '#ff8e86' : branchColor(data.branchTone),
          strokeWidth: data.overlay?.active ? 3 : 2,
        }}
      />
      <EdgeLabelRenderer>
        <WorkflowOverlayPanel
          data={data}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
        />
      </EdgeLabelRenderer>
    </>
  );
}

function branchColor(tone: 'negative' | 'neutral' | 'positive'): string {
  if (tone === 'positive') return '#b8f34a';
  if (tone === 'negative') return '#ff9b9b';
  return '#69a6ff';
}
