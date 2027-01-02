import { z } from 'zod';
import { connectorRunModeSchema } from './automatic-enrichment-policy';
import {
  editableCellValueSchema,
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
  collectFormulaColumnIds,
  FormulaDefinitionError,
  type FormulaExpression,
  formulaFunctionSchema,
  orderFormulaDependencyGraph,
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
/** Maximum synthetic rows across one template bundle. */
export const MAXIMUM_TEMPLATE_ROWS = 200;
/** Maximum serialized size of one template bundle. */
export const MAXIMUM_TEMPLATE_BYTES = 1_024 * 1_024;
/** Maximum JSON nesting depth anywhere in one template bundle. */
export const MAXIMUM_TEMPLATE_JSON_DEPTH = 32;

const MAXIMUM_TEMPLATE_REQUIREMENTS = 32;
const MAXIMUM_TEMPLATE_LITERAL_BYTES = 16_384;
const MAXIMUM_TEMPLATE_DESCRIPTION_CHARACTERS = 4_096;
const MAXIMUM_TEMPLATE_ROW_VALUES = 256;

const reviewedFormulaTextLiterals = new Set([
  'Qualify this company for a B2B software ICP.',
  '\nCompany: ',
  '\nDomain: ',
  '\nProfile: ',
  '\nEnrichment: ',
  '\nReturn exactly MATCH or REJECT.',
]);

const reviewedConnectorTextLiterals = new Map([
  [
    'openai.generate_text.instructions',
    new Set(['Return exactly MATCH or REJECT.']),
  ],
  ['openai.generate_text.model', new Set(['gpt-5.6-luna'])],
]);

const reviewedTemplateViewNames = new Set(['Run in template']);
const reviewedTemplateWorkflowNames = new Set([
  'BYOK GTM company qualification',
]);
const reviewedTemplateWorkflowNodeNames = new Set([
  'Table rows',
  'Enrich company with Hunter',
  'Qualify with OpenAI',
  'Filter Qualification normalized = MATCH',
  'Write GTM Matched Companies',
  'Write GTM Rejected Companies',
]);
const reviewedTemplateFilterTextLiterals = new Set(['MATCH']);
const reviewedTemplateSearchQueries = new Set<string>();
const reviewedTemplateJsonLiteralKeys = new Set(['metadata', 'rank']);

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

const displayNameSchema = z
  .string()
  .transform((value) => value.trim().normalize('NFKC'))
  .pipe(
    z
      .string()
      .min(1)
      .max(120)
      .refine(
        (value) => !hasControlCharacter(value),
        'Names cannot contain control characters.'
      )
  );

const templateCellValueSchema: z.ZodType<CellValue> = editableCellValueSchema;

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

/** An optional template credential selection at an API or persistence boundary. */
export const templateCredentialSelectionSchema = entityIdSchema.nullable();

const templateConnectorRequirementSchema = z.strictObject({
  actionId: connectorIdentifierSchema,
  connectorId: connectorIdentifierSchema,
  connectorVersion: connectorVersionSchema,
  credentialRequired: z.boolean(),
  id: entityIdSchema,
  manifestSha256: z.string().regex(/^[0-9a-f]{64}$/u),
  protocolVersion: z.enum(['1.0', '1.1', '1.2']),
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
  kind: z.enum(['byok-table.template', 'byok-grid.template']),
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

/** Raised when a literal has not been reviewed for portable template export. */
export class TemplateLiteralPolicyError extends Error {}

/** Projects a formula expression only when every literal is reviewed as safe. */
export function projectReviewedTemplateFormulaExpression(
  expression: FormulaExpression
): FormulaExpression {
  assertReviewedFormulaLiterals(expression);
  return expression;
}

/** Projects one connector literal only when its installed action field is reviewed as safe. */
export function projectReviewedTemplateConnectorLiteral<T>(
  requirement: TemplateBundle['requirements']['connectors'][number],
  key: string,
  value: T
): T {
  assertReviewedConnectorLiteral(requirement, key, value);
  return value;
}

/** Projects a saved view only when every arbitrary text literal is reviewed as safe. */
export function projectReviewedTemplateView(view: TemplateView): TemplateView {
  const parsed = templateViewSchema.parse(view);
  assertReviewedTemplateTextLiteral(
    parsed.name,
    reviewedTemplateViewNames,
    'Saved-view names'
  );
  assertReviewedTemplateFilterLiterals(parsed.filterTree);
  return parsed;
}

/** Projects a workflow only when every arbitrary graph text literal is reviewed as safe. */
export function projectReviewedTemplateWorkflow(
  workflow: TemplateWorkflow
): TemplateWorkflow {
  const parsed = templateWorkflowSchema.parse(workflow);
  assertReviewedTemplateTextLiteral(
    parsed.name,
    reviewedTemplateWorkflowNames,
    'Workflow names'
  );
  for (const node of parsed.graph.nodes) {
    assertReviewedTemplateTextLiteral(
      node.name,
      reviewedTemplateWorkflowNodeNames,
      'Workflow node labels'
    );
    if (node.kind === 'trigger.table_rows') {
      if (node.configuration.searchQuery !== null) {
        assertReviewedTemplateTextLiteral(
          node.configuration.searchQuery,
          reviewedTemplateSearchQueries,
          'Workflow trigger search queries'
        );
      }
    } else if (node.kind === 'logic.filter') {
      assertReviewedTemplateFilterLiterals(node.configuration.filterTree);
    }
  }
  return parsed;
}

function validateTemplateBundle(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  validateBundleBounds(bundle, context);
  validateUniqueIds(bundle, context);
  validateUniqueNames(bundle, context);
  validateTables(bundle, context);
  validateViews(bundle, context);
  validateWorkflows(bundle, context);
  validateForbiddenContent(bundle, context);
}

function validateBundleBounds(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  const rowCount = bundle.tables.reduce(
    (total, table) => total + (table.rows?.values.length ?? 0),
    0
  );
  if (rowCount > MAXIMUM_TEMPLATE_ROWS) {
    context.addIssue({
      code: 'custom',
      message: `A template bundle cannot contain more than ${MAXIMUM_TEMPLATE_ROWS} synthetic rows.`,
      path: ['tables'],
    });
  }
  if (utf8ByteLength(JSON.stringify(bundle)) > MAXIMUM_TEMPLATE_BYTES) {
    context.addIssue({
      code: 'custom',
      message: `A template bundle cannot exceed ${MAXIMUM_TEMPLATE_BYTES} bytes.`,
    });
  }
  if (jsonDepth(bundle) > MAXIMUM_TEMPLATE_JSON_DEPTH) {
    context.addIssue({
      code: 'custom',
      message: `A template bundle cannot be deeper than ${MAXIMUM_TEMPLATE_JSON_DEPTH} levels.`,
    });
  }
}

function validateUniqueNames(
  bundle: z.infer<typeof templateBundleShapeSchema>,
  context: z.RefinementCtx
): void {
  addDuplicateNameIssues(
    bundle.tables.map((table) => table.name),
    ['tables'],
    context,
    'table'
  );
  addDuplicateNameIssues(
    bundle.workflows.map((workflow) => workflow.name),
    ['workflows'],
    context,
    'workflow'
  );
  bundle.tables.forEach((table, tableIndex) =>
    addDuplicateNameIssues(
      table.columns.map((column) => column.name),
      ['tables', tableIndex, 'columns'],
      context,
      'column'
    )
  );
  const viewNamesByTable = new Map<string, Set<string>>();
  bundle.views.forEach((view, viewIndex) => {
    const normalized = view.name.toLocaleLowerCase();
    const names = viewNamesByTable.get(view.tableId) ?? new Set<string>();
    if (names.has(normalized)) {
      context.addIssue({
        code: 'custom',
        message:
          'Template saved-view names must be unique within each table ignoring case.',
        path: ['views', viewIndex, 'name'],
      });
    }
    names.add(normalized);
    viewNamesByTable.set(view.tableId, names);
  });
}

function addDuplicateNameIssues(
  names: readonly string[],
  path: Array<string | number>,
  context: z.RefinementCtx,
  kind: 'column' | 'table' | 'workflow'
): void {
  const seen = new Set<string>();
  names.forEach((name, index) => {
    const normalized = name.toLocaleLowerCase();
    if (seen.has(normalized)) {
      context.addIssue({
        code: 'custom',
        message: `Template ${kind} names must be unique ignoring case.`,
        path: [...path, index, 'name'],
      });
    }
    seen.add(normalized);
  });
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
  const requirements = new Map(
    bundle.requirements.connectors.map((requirement) => [
      requirement.id,
      requirement,
    ])
  );

  bundle.tables.forEach((table, tableIndex) => {
    const columns = new Map(table.columns.map((column) => [column.id, column]));
    const columnTypes = new Map<string, CellValueType>(
      table.columns.map((column) => [
        column.id,
        column.kind === 'connector' ? column.outputValueType : column.valueType,
      ])
    );

    const formulaDependencies: Array<{
      columnId: string;
      dependsOnColumnId: string;
    }> = [];
    const formulaIds: string[] = [];
    table.columns.forEach((column, columnIndex) => {
      if (column.kind === 'formula') {
        formulaIds.push(column.id);
        formulaDependencies.push(
          ...collectFormulaColumnIds(column.configuration.expression).map(
            (dependsOnColumnId) => ({
              columnId: column.id,
              dependsOnColumnId,
            })
          )
        );
        try {
          assertReviewedFormulaLiterals(column.configuration.expression);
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
      const requirement = requirements.get(column.requirementId);
      if (!requirement) {
        context.addIssue({
          code: 'custom',
          message:
            'Connector columns must reference a bundle-local requirement.',
          path: ['tables', tableIndex, 'columns', columnIndex, 'requirementId'],
        });
      }
      Object.entries(column.inputBindings).forEach(([key, binding]) => {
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
              key,
            ],
          });
        }
        if (binding.kind === 'literal' && requirement) {
          try {
            assertReviewedConnectorLiteral(requirement, key, binding.value);
          } catch (error) {
            context.addIssue({
              code: 'custom',
              message:
                error instanceof Error
                  ? error.message
                  : 'The connector literal is not safe for a template.',
              path: [
                'tables',
                tableIndex,
                'columns',
                columnIndex,
                'inputBindings',
                key,
                'value',
              ],
            });
          }
        }
      });
    });
    try {
      orderFormulaDependencyGraph(formulaIds, formulaDependencies);
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message:
          error instanceof FormulaDefinitionError
            ? error.message
            : 'The formula dependency graph is invalid.',
        path: ['tables', tableIndex, 'columns'],
      });
    }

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
    try {
      projectReviewedTemplateView(view);
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message:
          error instanceof Error
            ? error.message
            : 'The saved view contains an unreviewed template literal.',
        path: ['views', viewIndex],
      });
    }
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
      table.columns.map(
        (column) => [column.id, { column, tableId: table.id }] as const
      )
    )
  );
  const optionalWebhookDestinationIds = new Set(
    bundle.requirements.optionalDestinations.map(
      (destination) => destination.id
    )
  );

  bundle.workflows.forEach((workflow, workflowIndex) => {
    try {
      projectReviewedTemplateWorkflow(workflow);
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message:
          error instanceof Error
            ? error.message
            : 'The workflow contains an unreviewed template literal.',
        path: ['workflows', workflowIndex],
      });
    }
    const nodes = new Map(workflow.graph.nodes.map((node) => [node.id, node]));
    const incoming = new Map(
      workflow.graph.edges.map((edge) => [edge.targetNodeId, edge.sourceNodeId])
    );
    const sourceTables = new Map<string, string | undefined>();
    const sourceTableFor = (nodeId: string): string | undefined => {
      if (sourceTables.has(nodeId)) return sourceTables.get(nodeId);
      const node = nodes.get(nodeId);
      const tableId =
        node?.kind === 'trigger.table_rows'
          ? node.configuration.tableId
          : incoming.has(nodeId)
            ? sourceTableFor(incoming.get(nodeId)!)
            : undefined;
      sourceTables.set(nodeId, tableId);
      return tableId;
    };

    workflow.graph.nodes.forEach((node, nodeIndex) => {
      const path = ['workflows', workflowIndex, 'graph', 'nodes', nodeIndex];
      const sourceTableId = sourceTableFor(node.id);
      switch (node.kind) {
        case 'trigger.table_rows': {
          if (!tables.has(node.configuration.tableId)) {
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
        case 'action.enrich_column': {
          const selected = columns.get(node.configuration.columnId);
          if (selected?.column.kind !== 'connector') {
            context.addIssue({
              code: 'custom',
              message:
                'Enrichment nodes must reference a bundle-local connector column.',
              path: [...path, 'configuration', 'columnId'],
            });
          } else if (sourceTableId && selected.tableId !== sourceTableId) {
            context.addIssue({
              code: 'custom',
              message:
                'Enrichment nodes must reference a connector column in their trigger table.',
              path: [...path, 'configuration', 'columnId'],
            });
          }
          break;
        }
        case 'logic.filter':
          for (const filter of gridViewFilterLeaves(
            node.configuration.filterTree
          )) {
            const selected = columns.get(filter.columnId);
            if (!selected) {
              context.addIssue({
                code: 'custom',
                message:
                  'Workflow filters must reference a bundle-local column.',
                path: [...path, 'configuration', 'filterTree'],
              });
              continue;
            }
            if (sourceTableId && selected.tableId !== sourceTableId) {
              context.addIssue({
                code: 'custom',
                message:
                  'Workflow filters must reference columns in their trigger table.',
                path: [...path, 'configuration', 'filterTree'],
              });
            }
            const valueType =
              selected.column.kind === 'connector'
                ? selected.column.outputValueType
                : selected.column.valueType;
            if (!gridViewFilterAcceptsValueType(filter, valueType)) {
              context.addIssue({
                code: 'custom',
                message: `The workflow filter is not valid for a ${valueType} column.`,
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
          node.configuration.columnMappings.forEach((mapping, mappingIndex) => {
            const source = columns.get(mapping.sourceColumnId);
            const target = columns.get(mapping.targetColumnId);
            if (!source) {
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
            } else if (sourceTableId && source.tableId !== sourceTableId) {
              context.addIssue({
                code: 'custom',
                message:
                  'Write mappings must use a source column from their trigger table.',
                path: [
                  ...path,
                  'configuration',
                  'columnMappings',
                  mappingIndex,
                  'sourceColumnId',
                ],
              });
            }
            if (!target || target.tableId !== node.configuration.tableId) {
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
            if (source && target) {
              const sourceValueType =
                source.column.kind === 'connector'
                  ? source.column.outputValueType
                  : source.column.valueType;
              const targetValueType =
                target.column.kind === 'connector'
                  ? target.column.outputValueType
                  : target.column.valueType;
              if (sourceValueType !== targetValueType) {
                context.addIssue({
                  code: 'custom',
                  message:
                    'Write mappings must connect columns with the same value type.',
                  path: [
                    ...path,
                    'configuration',
                    'columnMappings',
                    mappingIndex,
                  ],
                });
              }
            }
          });
          break;
        }
        case 'destination.send_webhook':
          if (
            !optionalWebhookDestinationIds.has(node.configuration.destinationId)
          ) {
            context.addIssue({
              code: 'custom',
              message:
                'Webhook nodes must reference a bundle-local optional webhook destination.',
              path: [...path, 'configuration', 'destinationId'],
            });
          }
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

function assertReviewedTemplateTextLiteral(
  value: string,
  allowlist: ReadonlySet<string>,
  subject: string
): void {
  if (
    utf8ByteLength(value) > MAXIMUM_TEMPLATE_LITERAL_BYTES ||
    !allowlist.has(value)
  ) {
    throw new TemplateLiteralPolicyError(
      `${subject} must match the reviewed template allowlist.`
    );
  }
}

function assertReviewedTemplateFilterLiterals(
  filterTree: z.infer<typeof gridViewFilterTreeSchema>
): void {
  for (const filter of gridViewFilterLeaves(filterTree)) {
    if ('value' in filter && typeof filter.value === 'string') {
      assertReviewedTemplateTextLiteral(
        filter.value,
        reviewedTemplateFilterTextLiterals,
        'Filter text literals'
      );
    }
  }
}

function assertReviewedFormulaLiterals(expression: FormulaExpression): void {
  const pending = [expression];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    if (current.type === 'call') {
      pending.push(...current.args);
      continue;
    }
    if (current.type !== 'literal') continue;
    if (
      current.value.type === 'text' &&
      !reviewedFormulaTextLiterals.has(current.value.value)
    ) {
      throw new TemplateLiteralPolicyError(
        'Formula text literals must match the reviewed template allowlist.'
      );
    }
    if (current.value.type === 'json') {
      assertReviewedJsonLiteral(current.value.value, 'Formula JSON literals');
    }
  }
}

function assertReviewedConnectorLiteral(
  requirement: z.infer<typeof templateConnectorRequirementSchema>,
  key: string,
  value: unknown
): void {
  if (typeof value !== 'string') {
    assertReviewedJsonLiteral(value, 'Connector literals');
    return;
  }
  const field = `${requirement.connectorId}.${requirement.actionId}.${key}`;
  if (reviewedConnectorTextLiterals.get(field)?.has(value)) return;
  throw new TemplateLiteralPolicyError(
    `Connector literal ${field} is not on the reviewed template allowlist.`
  );
}

function assertReviewedJsonLiteral(value: unknown, subject: string): void {
  const pending: Array<{ depth: number; value: unknown }> = [
    { depth: 1, value },
  ];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    if (current.depth > MAXIMUM_TEMPLATE_JSON_DEPTH) {
      throw new TemplateLiteralPolicyError(
        `${subject} cannot be deeper than ${MAXIMUM_TEMPLATE_JSON_DEPTH} levels.`
      );
    }
    if (typeof current.value === 'string') {
      throw new TemplateLiteralPolicyError(
        `${subject} cannot contain unreviewed strings.`
      );
    }
    if (Array.isArray(current.value)) {
      pending.push(
        ...current.value.map((child) => ({
          depth: current.depth + 1,
          value: child,
        }))
      );
    } else if (current.value !== null && typeof current.value === 'object') {
      pending.push(
        ...Object.entries(current.value).map(([key, child]) => {
          assertReviewedTemplateTextLiteral(
            key,
            reviewedTemplateJsonLiteralKeys,
            `${subject} object keys`
          );
          return { depth: current.depth + 1, value: child };
        })
      );
    }
  }
  const serialized = JSON.stringify(value);
  if (
    serialized === undefined ||
    utf8ByteLength(serialized) > MAXIMUM_TEMPLATE_LITERAL_BYTES
  ) {
    throw new TemplateLiteralPolicyError(
      `${subject} cannot exceed ${MAXIMUM_TEMPLATE_LITERAL_BYTES} bytes.`
    );
  }
}

function jsonDepth(value: unknown): number {
  let maximum = 0;
  const pending: Array<{ depth: number; value: unknown }> = [
    { depth: 1, value },
  ];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    maximum = Math.max(maximum, current.depth);
    if (current.depth > MAXIMUM_TEMPLATE_JSON_DEPTH) return current.depth;
    if (Array.isArray(current.value)) {
      pending.push(
        ...current.value.map((child) => ({
          depth: current.depth + 1,
          value: child,
        }))
      );
    } else if (current.value !== null && typeof current.value === 'object') {
      pending.push(
        ...Object.values(current.value).map((child) => ({
          depth: current.depth + 1,
          value: child,
        }))
      );
    }
  }
  return maximum;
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
