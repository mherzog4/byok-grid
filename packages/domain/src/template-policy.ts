import { z } from 'zod';
import { connectorRunModeSchema } from './automatic-enrichment-policy';
import {
  editableInputValueTypeSchema,
  type CellValue,
  type CellValueType,
} from './cell-values';
import {
  connectorIdentifierSchema,
  connectorVersionSchema,
  entityIdSchema,
} from './identifiers';
import {
  gridViewFilterAcceptsValueType,
  gridViewFilterLeaves,
  gridViewFilterTreeSchema,
  gridViewSortSchema,
} from './grid-view-policy';
import {
  type FormulaExpression,
  formulaFunctionSchema,
  validateFormulaDefinition,
} from './formulas';
import { workflowDraftGraphSchema } from './workflow-policy';

/** Maximum tables in one portable template bundle. */
export const MAXIMUM_TEMPLATE_TABLES = 20;
/** Maximum columns in one template table. */
export const MAXIMUM_TEMPLATE_COLUMNS_PER_TABLE = 256;
/** Maximum synthetic rows in one template table. */
export const MAXIMUM_TEMPLATE_ROWS_PER_TABLE = 100;
/** Maximum saved views in one template bundle. */
export const MAXIMUM_TEMPLATE_VIEWS = 100;
/** Maximum draft workflows in one template bundle. */
export const MAXIMUM_TEMPLATE_WORKFLOWS = 20;

const MAXIMUM_TEMPLATE_REQUIREMENTS = 32;
const MAXIMUM_TEMPLATE_LITERAL_BYTES = 16_384;
const MAXIMUM_TEMPLATE_DESCRIPTION_CHARACTERS = 4_096;
const MAXIMUM_TEMPLATE_ROW_VALUES = 256;

const displayNameSchema = z
  .string()
  .transform((value) => value.trim().normalize('NFKC'))
  .pipe(
    z
      .string()
      .min(1)
      .max(120)
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/u.test(value),
        'Names cannot contain control characters.'
      )
  );

const templateCellValueSchema: z.ZodType<CellValue> = z.discriminatedUnion(
  'type',
  [
    z.strictObject({ type: z.literal('empty'), value: z.null() }),
    z.strictObject({ type: z.literal('text'), value: z.string() }),
    z.strictObject({ type: z.literal('number'), value: z.number().finite() }),
    z.strictObject({ type: z.literal('boolean'), value: z.boolean() }),
    z.strictObject({ type: z.literal('timestamp'), value: z.iso.datetime() }),
    z.strictObject({ type: z.literal('json'), value: z.json() }),
  ]
);

const templateFormulaExpressionSchema: z.ZodType<FormulaExpression> = z.lazy(
  () =>
    z.discriminatedUnion('type', [
      z.strictObject({ columnId: entityIdSchema, type: z.literal('column') }),
      z.strictObject({
        type: z.literal('literal'),
        value: templateCellValueSchema,
      }),
      z.strictObject({
        args: z.array(templateFormulaExpressionSchema).min(1).max(16),
        function: formulaFunctionSchema,
        type: z.literal('call'),
      }),
    ])
);

const templateColumnBindingSchema = z.strictObject({
  columnId: entityIdSchema,
  kind: z.literal('column'),
});

const templateLiteralBindingSchema = z
  .strictObject({
    kind: z.literal('literal'),
    value: z.json(),
  })
  .refine(
    (binding) =>
      utf8ByteLength(JSON.stringify(binding.value)) <=
      MAXIMUM_TEMPLATE_LITERAL_BYTES,
    'A template connector literal cannot exceed 16 KiB.'
  );

const templateInputBindingSchema = z.discriminatedUnion('kind', [
  templateColumnBindingSchema,
  templateLiteralBindingSchema,
]);

const templateInputColumnSchema = z.strictObject({
  id: entityIdSchema,
  kind: z.literal('input'),
  name: displayNameSchema,
  valueType: editableInputValueTypeSchema,
});

const templateFormulaColumnSchema = z.strictObject({
  configuration: z.strictObject({
    expression: templateFormulaExpressionSchema,
    version: z.literal(1),
  }),
  id: entityIdSchema,
  kind: z.literal('formula'),
  name: displayNameSchema,
  valueType: editableInputValueTypeSchema,
});

const templateConnectorColumnSchema = z.strictObject({
  id: entityIdSchema,
  inputBindings: z
    .record(connectorIdentifierSchema, templateInputBindingSchema)
    .refine(
      (bindings) => Object.keys(bindings).length > 0,
      'A connector column needs at least one input binding.'
    )
    .refine(
      (bindings) => Object.keys(bindings).length <= 32,
      'A connector column cannot bind more than 32 inputs.'
    ),
  kind: z.literal('connector'),
  name: displayNameSchema,
  outputValueType: z.enum(['boolean', 'json', 'number', 'text']),
  protocolVersion: z.enum(['1.0', '1.1', '1.2']),
  requirementId: entityIdSchema,
  runMode: connectorRunModeSchema,
});

const templateColumnSchema = z.discriminatedUnion('kind', [
  templateInputColumnSchema,
  templateFormulaColumnSchema,
  templateConnectorColumnSchema,
]);

const templateRowsSchema = z.strictObject({
  dataClass: z.literal('synthetic'),
  values: z
    .array(
      z.strictObject({
        id: entityIdSchema,
        values: z
          .record(entityIdSchema, templateCellValueSchema)
          .refine(
            (values) =>
              Object.keys(values).length <= MAXIMUM_TEMPLATE_ROW_VALUES,
            `A template row cannot contain more than ${MAXIMUM_TEMPLATE_ROW_VALUES} values.`
          ),
      })
    )
    .max(MAXIMUM_TEMPLATE_ROWS_PER_TABLE),
});

const templateTableSchema = z.strictObject({
  columns: z
    .array(templateColumnSchema)
    .min(1)
    .max(MAXIMUM_TEMPLATE_COLUMNS_PER_TABLE),
  id: entityIdSchema,
  name: displayNameSchema,
  rows: templateRowsSchema.optional(),
});

const templateViewSchema = z.strictObject({
  filterTree: gridViewFilterTreeSchema,
  id: entityIdSchema,
  name: displayNameSchema,
  sort: gridViewSortSchema.nullable(),
  tableId: entityIdSchema,
});

const templateWorkflowSchema = z.strictObject({
  graph: workflowDraftGraphSchema,
  id: entityIdSchema,
  name: displayNameSchema,
});

const templateConnectorRequirementSchema = z.strictObject({
  actionId: connectorIdentifierSchema,
  connectorId: connectorIdentifierSchema,
  connectorVersion: connectorVersionSchema,
  credentialRequired: z.boolean(),
  id: entityIdSchema,
});

const templateOptionalDestinationSchema = z.strictObject({
  enabledByDefault: z.literal(false),
  id: entityIdSchema,
  kind: z.literal('webhook'),
});

const templateBundleShapeSchema = z.strictObject({
  description: z
    .string()
    .trim()
    .min(1)
    .max(MAXIMUM_TEMPLATE_DESCRIPTION_CHARACTERS),
  id: entityIdSchema,
  kind: z.literal('byok-grid.template'),
  name: displayNameSchema,
  requirements: z.strictObject({
    connectors: z
      .array(templateConnectorRequirementSchema)
      .max(MAXIMUM_TEMPLATE_REQUIREMENTS),
    optionalDestinations: z
      .array(templateOptionalDestinationSchema)
      .max(MAXIMUM_TEMPLATE_REQUIREMENTS),
  }),
  schemaVersion: z.literal(1),
  tables: z.array(templateTableSchema).min(1).max(MAXIMUM_TEMPLATE_TABLES),
  version: connectorVersionSchema,
  views: z.array(templateViewSchema).max(MAXIMUM_TEMPLATE_VIEWS),
  workflows: z
    .array(templateWorkflowSchema)
    .min(1)
    .max(MAXIMUM_TEMPLATE_WORKFLOWS),
});

/** Strict schema for a version 1 provider-neutral template bundle. */
export const templateBundleSchema = templateBundleShapeSchema.superRefine(
  validateTemplateBundle
);

/** A parsed provider-neutral template bundle. */
export type TemplateBundle = z.infer<typeof templateBundleSchema>;
/** A table and its optional synthetic seed rows in a template bundle. */
export type TemplateTable = TemplateBundle['tables'][number];
/** A saved grid view in a template bundle. */
export type TemplateView = TemplateBundle['views'][number];
/** A portable workflow draft in a template bundle. */
export type TemplateWorkflow = TemplateBundle['workflows'][number];

function validateTemplateBundle(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  validateUniqueIds(bundle, context);
  validateTables(bundle, context);
  validateViews(bundle, context);
  validateWorkflows(bundle, context);
  validateForbiddenContent(bundle, context);
}

function validateUniqueIds(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  const ids = new Map<string, string>();
  const add = (id: string, path: string) => {
    const existing = ids.get(id);
    if (existing !== undefined) {
      context.addIssue({
        code: 'custom',
        message: `Bundle-local IDs must be unique; ${path} repeats ${existing}.`,
        path: path.split('.'),
      });
      return;
    }
    ids.set(id, path);
  };

  add(bundle.id, 'id');
  bundle.requirements.connectors.forEach((requirement, index) =>
    add(requirement.id, `requirements.connectors.${index}.id`)
  );
  bundle.requirements.optionalDestinations.forEach((destination, index) =>
    add(destination.id, `requirements.optionalDestinations.${index}.id`)
  );
  bundle.tables.forEach((table, tableIndex) => {
    add(table.id, `tables.${tableIndex}.id`);
    table.columns.forEach((column, columnIndex) =>
      add(column.id, `tables.${tableIndex}.columns.${columnIndex}.id`)
    );
    table.rows?.values.forEach((row, rowIndex) =>
      add(row.id, `tables.${tableIndex}.rows.values.${rowIndex}.id`)
    );
  });
  bundle.views.forEach((view, index) => add(view.id, `views.${index}.id`));
  bundle.workflows.forEach((workflow, workflowIndex) => {
    add(workflow.id, `workflows.${workflowIndex}.id`);
    workflow.graph.nodes.forEach((node, nodeIndex) =>
      add(node.id, `workflows.${workflowIndex}.graph.nodes.${nodeIndex}.id`)
    );
    workflow.graph.edges.forEach((edge, edgeIndex) =>
      add(edge.id, `workflows.${workflowIndex}.graph.edges.${edgeIndex}.id`)
    );
  });
}

function validateTables(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  const requirements = new Set(
    bundle.requirements.connectors.map((requirement) => requirement.id)
  );

  bundle.tables.forEach((table, tableIndex) => {
    const columns = new Map(table.columns.map((column) => [column.id, column]));
    const columnTypes = new Map<string, CellValueType>(
      table.columns.map((column) => [
        column.id,
        column.kind === 'connector' ? column.outputValueType : column.valueType,
      ])
    );

    table.columns.forEach((column, columnIndex) => {
      if (column.kind === 'formula') {
        try {
          const resultType = validateFormulaDefinition(
            column.configuration.expression,
            columnTypes
          );
          if (resultType !== column.valueType) {
            context.addIssue({
              code: 'custom',
              message: `Formula result type ${resultType} does not match declared type ${column.valueType}.`,
              path: ['tables', tableIndex, 'columns', columnIndex, 'valueType'],
            });
          }
        } catch (error) {
          context.addIssue({
            code: 'custom',
            message:
              error instanceof Error
                ? error.message
                : 'The formula definition is invalid.',
            path: [
              'tables',
              tableIndex,
              'columns',
              columnIndex,
              'configuration',
              'expression',
            ],
          });
        }
      }
      if (column.kind !== 'connector') return;
      if (!requirements.has(column.requirementId)) {
        context.addIssue({
          code: 'custom',
          message:
            'Connector columns must reference a bundle-local requirement.',
          path: ['tables', tableIndex, 'columns', columnIndex, 'requirementId'],
        });
      }
      Object.values(column.inputBindings).forEach((binding) => {
        if (binding.kind === 'column' && !columns.has(binding.columnId)) {
          context.addIssue({
            code: 'custom',
            message:
              'Connector inputs must reference a bundle-local column in the same table.',
            path: [
              'tables',
              tableIndex,
              'columns',
              columnIndex,
              'inputBindings',
            ],
          });
        }
      });
    });

    table.rows?.values.forEach((row, rowIndex) => {
      Object.entries(row.values).forEach(([columnId, value]) => {
        const column = columns.get(columnId);
        const path = [
          'tables',
          tableIndex,
          'rows',
          'values',
          rowIndex,
          'values',
          columnId,
        ];
        if (column?.kind !== 'input') {
          context.addIssue({
            code: 'custom',
            message: 'Synthetic rows can set only bundle-local input columns.',
            path,
          });
          return;
        }
        if (value.type !== 'empty' && value.type !== column.valueType) {
          context.addIssue({
            code: 'custom',
            message: `Row value type ${value.type} does not match input column type ${column.valueType}.`,
            path,
          });
        }
      });
    });
  });
}

function validateViews(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  const tables = new Map(bundle.tables.map((table) => [table.id, table]));
  bundle.views.forEach((view, viewIndex) => {
    const table = tables.get(view.tableId);
    if (!table) {
      context.addIssue({
        code: 'custom',
        message: 'Views must reference a bundle-local table.',
        path: ['views', viewIndex, 'tableId'],
      });
      return;
    }
    const columns = new Map(table.columns.map((column) => [column.id, column]));
    for (const filter of gridViewFilterLeaves(view.filterTree)) {
      const column = columns.get(filter.columnId);
      if (!column) {
        context.addIssue({
          code: 'custom',
          message:
            'View filters must reference a bundle-local column in the view table.',
          path: ['views', viewIndex, 'filterTree'],
        });
        continue;
      }
      const valueType =
        column.kind === 'connector' ? column.outputValueType : column.valueType;
      if (!gridViewFilterAcceptsValueType(filter, valueType)) {
        context.addIssue({
          code: 'custom',
          message: `The view filter is not valid for a ${valueType} column.`,
          path: ['views', viewIndex, 'filterTree'],
        });
      }
    }
    if (view.sort && !columns.has(view.sort.columnId)) {
      context.addIssue({
        code: 'custom',
        message:
          'View sorting must reference a bundle-local column in the view table.',
        path: ['views', viewIndex, 'sort', 'columnId'],
      });
    }
  });
}

function validateWorkflows(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  const tables = new Map(bundle.tables.map((table) => [table.id, table]));
  const views = new Map(bundle.views.map((view) => [view.id, view]));
  const columns = new Map(
    bundle.tables.flatMap((table) =>
      table.columns.map((column) => [column.id, column] as const)
    )
  );

  bundle.workflows.forEach((workflow, workflowIndex) => {
    workflow.graph.nodes.forEach((node, nodeIndex) => {
      const path = ['workflows', workflowIndex, 'graph', 'nodes', nodeIndex];
      switch (node.kind) {
        case 'trigger.table_rows': {
          const table = tables.get(node.configuration.tableId);
          if (!table) {
            context.addIssue({
              code: 'custom',
              message: 'Workflow triggers must reference a bundle-local table.',
              path: [...path, 'configuration', 'tableId'],
            });
          }
          const viewId = node.configuration.viewId;
          if (
            viewId !== null &&
            views.get(viewId)?.tableId !== node.configuration.tableId
          ) {
            context.addIssue({
              code: 'custom',
              message:
                'Workflow trigger views must belong to the trigger table.',
              path: [...path, 'configuration', 'viewId'],
            });
          }
          break;
        }
        case 'action.enrich_column':
          if (columns.get(node.configuration.columnId)?.kind !== 'connector') {
            context.addIssue({
              code: 'custom',
              message:
                'Enrichment nodes must reference a bundle-local connector column.',
              path: [...path, 'configuration', 'columnId'],
            });
          }
          break;
        case 'logic.filter':
          for (const filter of gridViewFilterLeaves(
            node.configuration.filterTree
          )) {
            if (!columns.has(filter.columnId)) {
              context.addIssue({
                code: 'custom',
                message:
                  'Workflow filters must reference a bundle-local column.',
                path: [...path, 'configuration', 'filterTree'],
              });
            }
          }
          break;
        case 'destination.write_table': {
          const table = tables.get(node.configuration.tableId);
          if (!table) {
            context.addIssue({
              code: 'custom',
              message:
                'Write destinations must reference a bundle-local table.',
              path: [...path, 'configuration', 'tableId'],
            });
          }
          const targetColumns = new Set(
            table?.columns.map((column) => column.id) ?? []
          );
          node.configuration.columnMappings.forEach((mapping, mappingIndex) => {
            if (!columns.has(mapping.sourceColumnId)) {
              context.addIssue({
                code: 'custom',
                message:
                  'Write mappings must use a bundle-local source column.',
                path: [
                  ...path,
                  'configuration',
                  'columnMappings',
                  mappingIndex,
                  'sourceColumnId',
                ],
              });
            }
            if (!targetColumns.has(mapping.targetColumnId)) {
              context.addIssue({
                code: 'custom',
                message:
                  'Write mappings must use a target column in the destination table.',
                path: [
                  ...path,
                  'configuration',
                  'columnMappings',
                  mappingIndex,
                  'targetColumnId',
                ],
              });
            }
          });
          break;
        }
        case 'destination.send_webhook':
          context.addIssue({
            code: 'custom',
            message:
              'Template workflows cannot contain outbound webhook nodes.',
            path,
          });
          break;
      }
    });
  });
}

const forbiddenKeys = new Set([
  'accesskey',
  'accesstoken',
  'apikey',
  'apisecret',
  'authorization',
  'authtoken',
  'bearertoken',
  'cellrunhistory',
  'clientsecret',
  'credentialid',
  'encryptedcredential',
  'encryptedcredentialvalue',
  'history',
  'password',
  'privatekey',
  'provideroutput',
  'reactflow',
  'reactflowstate',
  'refreshtoken',
  'runhistory',
  'secret',
  'secretaccesskey',
  'secretkey',
  'sessiontoken',
  'signingsecret',
  'sourcecursor',
  'token',
  'workspaceid',
  'xstate',
  'xstatesnapshot',
]);

function validateForbiddenContent(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  visitJson(bundle, [], (key, value, path) => {
    if (key !== undefined && forbiddenKeys.has(normalizeKey(key))) {
      context.addIssue({
        code: 'custom',
        message: `Forbidden template content: ${key}.`,
        path,
      });
    }
    if (typeof value === 'string' && hasUrlCredentials(value)) {
      context.addIssue({
        code: 'custom',
        message: 'Template endpoint URLs cannot contain credentials.',
        path,
      });
    }
  });
}

function visitJson(
  value: unknown,
  path: Array<string | number>,
  visit: (
    key: string | undefined,
    value: unknown,
    path: Array<string | number>
  ) => void,
  key?: string
): void {
  visit(key, value, path);
  if (Array.isArray(value)) {
    value.forEach((child, index) => visitJson(child, [...path, index], visit));
    return;
  }
  if (value === null || typeof value !== 'object') return;
  Object.entries(value).forEach(([childKey, child]) =>
    visitJson(child, [...path, childKey], visit, childKey)
  );
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replaceAll(/[^a-z0-9]/gu, '');
}

const credentialQueryParameters = new Set([
  'accesskey',
  'accesstoken',
  'apikey',
  'apisecret',
  'authorization',
  'authtoken',
  'key',
  'password',
  'secret',
  'signature',
  'token',
]);

function hasUrlCredentials(value: string): boolean {
  if (!/^https?:\/\//iu.test(value)) return false;
  if (/^https?:\/\/[^/?#\s]*@/iu.test(value)) return true;
  const queryStart = value.indexOf('?');
  if (queryStart === -1) return false;
  const hashStart = value.indexOf('#', queryStart);
  const query = value.slice(
    queryStart + 1,
    hashStart === -1 ? undefined : hashStart
  );
  return query.split('&').some((part) => {
    const encodedKey = part.split('=', 1)[0] ?? '';
    try {
      return credentialQueryParameters.has(
        normalizeKey(decodeURIComponent(encodedKey.replaceAll('+', ' ')))
      );
    } catch {
      return false;
    }
  });
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) continue;
    bytes +=
      codePoint <= 0x7f
        ? 1
        : codePoint <= 0x7ff
          ? 2
          : codePoint <= 0xffff
            ? 3
            : 4;
  }
  return bytes;
}
