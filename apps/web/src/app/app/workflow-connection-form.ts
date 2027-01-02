'use client';

import { workflowNodePorts } from '@byok-table/domain';
import { createElement, useState, type ChangeEvent } from 'react';
import type {
  WorkflowCanvasEdge,
  WorkflowCanvasNode,
} from './workflow-editor-model';

/** Keyboard-operable alternative to dragging workflow connection handles. */
export function WorkflowConnectionForm({
  edges,
  nodes,
  onConnect,
}: {
  edges: readonly WorkflowCanvasEdge[];
  nodes: readonly WorkflowCanvasNode[];
  onConnect: (connection: {
    source: string;
    sourceHandle: string;
    target: string;
    targetHandle: string;
  }) => void;
}) {
  const sources = nodes.flatMap((node) =>
    workflowNodePorts(node.data.node.kind).outputs.map((port) => ({
      label: `${node.data.node.name}: ${port.label}`,
      nodeId: node.id,
      portId: port.id,
      value: connectionOptionValue(node.id, port.id),
    }))
  );
  const targets = nodes.flatMap((node) =>
    workflowNodePorts(node.data.node.kind).inputs.map((port) => ({
      disabled: edges.some(
        (edge) => edge.target === node.id && edge.targetHandle === port.id
      ),
      label: `${node.data.node.name}: ${port.label}`,
      nodeId: node.id,
      portId: port.id,
      value: connectionOptionValue(node.id, port.id),
    }))
  );
  const [sourceValue, setSourceValue] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const source = sources.find((option) => option.value === sourceValue);
  const target = targets.find((option) => option.value === targetValue);

  return createElement(
    'fieldset',
    { className: 'workflow-connection-form' },
    createElement('legend', null, 'Connect route with keyboard'),
    createElement(
      'label',
      null,
      'From output',
      createElement(
        'select',
        {
          onChange: (event: ChangeEvent<HTMLSelectElement>) =>
            setSourceValue(event.currentTarget.value),
          value: sourceValue,
        },
        createElement('option', { value: '' }, 'Select an output'),
        sources.map((option) =>
          createElement(
            'option',
            { key: option.value, value: option.value },
            option.label
          )
        )
      )
    ),
    createElement(
      'label',
      null,
      'To input',
      createElement(
        'select',
        {
          onChange: (event: ChangeEvent<HTMLSelectElement>) =>
            setTargetValue(event.currentTarget.value),
          value: targetValue,
        },
        createElement('option', { value: '' }, 'Select an input'),
        targets.map((option) =>
          createElement(
            'option',
            {
              disabled: option.disabled,
              key: option.value,
              value: option.value,
            },
            `${option.label}${option.disabled ? ' (connected)' : ''}`
          )
        )
      )
    ),
    createElement(
      'button',
      {
        disabled: !source || !target,
        onClick: () => {
          if (!source || !target) return;
          onConnect({
            source: source.nodeId,
            sourceHandle: source.portId,
            target: target.nodeId,
            targetHandle: target.portId,
          });
          setTargetValue('');
        },
        type: 'button',
      },
      'Connect route'
    )
  );
}

function connectionOptionValue(nodeId: string, portId: string): string {
  return `${nodeId}:${portId}`;
}
