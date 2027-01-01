import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  executeWorkflowRun: vi.fn(async () => ({ status: 'drained' as const })),
  task: vi.fn((options: unknown) => options),
}));

vi.mock('./hatchet', () => ({
  workflowHatchet: { task: mocks.task },
}));
vi.mock('./execute-workflow-run', () => ({
  executeWorkflowRun: mocks.executeWorkflowRun,
  MAXIMUM_WORKFLOW_RUN_RETRIES: 2,
}));
vi.mock('./apply-csv-import', () => ({
  applySqliteCsvImport: vi.fn(),
  MAXIMUM_CSV_IMPORT_RETRIES: 2,
}));
vi.mock('./apply-ingestion-batch', () => ({
  applySqliteIngestionBatch: vi.fn(),
  MAXIMUM_INGESTION_BATCH_RETRIES: 2,
}));
vi.mock('./execute-cell-run', () => ({
  executeSqliteCellRun: vi.fn(),
  MAXIMUM_SQLITE_CELL_RUN_RETRIES: 2,
}));
vi.mock('./execute-source-run', () => ({
  executeSqliteSourceRun: vi.fn(),
  MAXIMUM_SOURCE_RUN_RETRIES: 2,
}));
vi.mock('./execute-webhook-delivery', () => ({
  executeSqliteWebhookDelivery: vi.fn(),
  MAXIMUM_WEBHOOK_RETRIES: 2,
}));
vi.mock('./execute-writeback-delivery', () => ({
  executeSqliteWritebackDelivery: vi.fn(),
  MAXIMUM_WRITEBACK_RETRIES: 2,
}));
vi.mock('./expand-bulk-run', () => ({
  expandSqliteBulkRun: vi.fn(),
  MAXIMUM_BULK_RUN_RETRIES: 2,
}));
vi.mock('./process-row-settlement', () => ({
  MAXIMUM_ROW_SETTLEMENT_RETRIES: 2,
  runSqliteRowSettlement: vi.fn(),
}));
vi.mock('./answer-assistant-question', () => ({
  answerSqliteAssistantQuestion: vi.fn(),
  MAXIMUM_ASSISTANT_QUESTION_RETRIES: 0,
}));

import { hatchetTasks } from './hatchet-tasks';
import { resolveWorkerTask } from './task-handlers';

const input = {
  runId: '00000000-0000-4000-8000-000000000901',
  workspaceId: '00000000-0000-4000-8000-000000000902',
};

describe('workflow run Promise dispatch adapters', () => {
  beforeEach(() => {
    mocks.executeWorkflowRun.mockClear();
  });

  it('keeps the local outbox adapter on the Effect execution seam', async () => {
    const task = resolveWorkerTask({
      attempt: 1,
      eventType: 'workflow.run_requested',
      payload: input,
    });

    await expect(task.execute()).resolves.toEqual({ status: 'drained' });
    expect(mocks.executeWorkflowRun).toHaveBeenCalledWith(input);
  });

  it('keeps the Hatchet adapter on the same Promise interface', async () => {
    const task = hatchetTasks.find(
      (candidate) => candidate.name === 'execute-workflow-run'
    ) as unknown as {
      fn: (value: unknown) => Promise<unknown>;
      name: string;
    };

    await expect(task.fn(input)).resolves.toEqual({ status: 'drained' });
    expect(mocks.executeWorkflowRun).toHaveBeenCalledWith(input);
  });
});
