import {
  MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES,
  type EditableInputValueType,
} from '@byok-table/domain';
import { createElement, type ChangeEvent, type ReactElement } from 'react';
import {
  workflowSyntheticFixtureKey,
  type WorkflowSyntheticFixtureDrafts,
} from './workflow-editor-model';

/** Renders bounded, transient synthetic output inputs for local simulation. */
export function WorkflowSyntheticFixtureEditor({
  drafts,
  errors,
  nodes,
  onChange,
  onClear,
  rows,
}: {
  drafts: WorkflowSyntheticFixtureDrafts;
  errors: Readonly<Record<string, string | undefined>>;
  nodes: ReadonlyArray<{
    columnName: string;
    id: string;
    name: string;
    valueType: EditableInputValueType;
  }>;
  onChange: (
    nodeId: string,
    rowId: string,
    valueType: EditableInputValueType,
    draft: string
  ) => void;
  onClear: (nodeId: string, rowId: string) => void;
  rows: ReadonlyArray<{ id: string; label: string }>;
}): ReactElement | null {
  if (nodes.length === 0 || rows.length === 0) return null;
  return createElement(
    'section',
    {
      'aria-label': 'Synthetic enrichment outputs',
      className: 'workflow-synthetic-fixtures',
    },
    createElement(
      'div',
      null,
      createElement('strong', null, 'Synthetic enrichment outputs'),
      createElement(
        'span',
        null,
        'Transient only. Providers and network calls are not used.'
      )
    ),
    ...nodes.map((node) =>
      createElement(
        'fieldset',
        { key: node.id },
        createElement('legend', null, `${node.name} → ${node.columnName}`),
        ...rows.map((row) => {
          const key = workflowSyntheticFixtureKey(node.id, row.id);
          const fixture = drafts[key];
          const error = errors[key];
          const inputId = `workflow-synthetic-${node.id}-${row.id}`;
          const errorId = `${inputId}-error`;
          const onInputChange = (
            event: ChangeEvent<
              HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
            >
          ) =>
            onChange(
              node.id,
              row.id,
              node.valueType,
              event.currentTarget.value
            );
          const accessibleInput = {
            'aria-describedby': error ? errorId : undefined,
            'aria-invalid': error ? true : undefined,
            id: inputId,
            onChange: onInputChange,
            value: fixture?.draft ?? '',
          };
          const input =
            node.valueType === 'boolean'
              ? createElement(
                  'select',
                  accessibleInput,
                  createElement('option', { value: '' }, 'Empty'),
                  createElement('option', { value: 'true' }, 'True'),
                  createElement('option', { value: 'false' }, 'False')
                )
              : node.valueType === 'json'
                ? createElement('textarea', {
                    ...accessibleInput,
                    maxLength: MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES,
                    placeholder: '{"key":"value"}',
                  })
                : createElement('input', {
                    ...accessibleInput,
                    inputMode:
                      node.valueType === 'number' ? 'decimal' : undefined,
                    maxLength:
                      node.valueType === 'text'
                        ? MAXIMUM_WORKFLOW_SIMULATION_FIXTURE_BYTES
                        : undefined,
                    step: node.valueType === 'number' ? 'any' : undefined,
                    type:
                      node.valueType === 'number'
                        ? 'number'
                        : node.valueType === 'timestamp'
                          ? 'datetime-local'
                          : 'text',
                  });
          return createElement(
            'div',
            { className: 'workflow-synthetic-fixture', key: row.id },
            createElement('label', { htmlFor: inputId }, `${row.label} output`),
            input,
            fixture
              ? createElement(
                  'button',
                  {
                    'aria-label': `Clear synthetic output for ${node.name}, ${row.label}`,
                    onClick: () => onClear(node.id, row.id),
                    type: 'button',
                  },
                  'Clear'
                )
              : null,
            error
              ? createElement('p', { id: errorId, role: 'alert' }, error)
              : null
          );
        })
      )
    )
  );
}
