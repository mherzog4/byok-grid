import {
  extractConnectorCellValue,
  getConnectorManifest,
} from '@byok-table/connectors';
import type { CellValue } from '@byok-table/domain';

/**
 * Gives the cell value that a stored run output maps to. It uses the same
 * mapping as the worker (`apps/workflow-worker/src/execute-cell-run.ts`), so
 * history and revert show the value that the run wrote.
 */
export function deriveRunCellValue(run: {
  actionId: string;
  connectorId: string;
  connectorVersion: string;
  output: unknown;
  status: string;
}): CellValue | null {
  if (run.status !== 'succeeded') return null;
  try {
    if (run.connectorId === 'http_waterfall') {
      return extractConnectorCellValue(run.output, { valueType: 'json' });
    }
    const action = getConnectorManifest(
      run.connectorId,
      run.connectorVersion
    )?.actions.find((candidate) => candidate.id === run.actionId);
    return action
      ? extractConnectorCellValue(run.output, action.cellOutput)
      : null;
  } catch {
    return null;
  }
}
