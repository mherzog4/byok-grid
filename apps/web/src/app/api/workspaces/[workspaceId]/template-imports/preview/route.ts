import {
  applySqliteTemplateImport,
  previewSqliteTemplateImport,
} from '@byok-grid/db';
import {
  byokGtmCredentialSelections,
  loadByokGtmTemplate,
  requireByokGtmTemplateReadiness,
} from '@/lib/byok-gtm-template';
import { getApiUser } from '@/lib/grid-api';
import { unexpectedApiErrorResponse } from '@/lib/request-correlation';
import { sqliteDb } from '@/lib/sqlite-database';
import { createTemplateImportPreviewHandler } from '../handler';

export const POST = createTemplateImportPreviewHandler({
  apply: async (db, input) => {
    await requireByokGtmTemplateReadiness(db, input);
    return applySqliteTemplateImport(db, input);
  },
  bundle: loadByokGtmTemplate(),
  credentialSelections: byokGtmCredentialSelections,
  db: sqliteDb,
  getUser: getApiUser,
  preview: async (db, input) => {
    await requireByokGtmTemplateReadiness(db, input);
    return previewSqliteTemplateImport(db, input);
  },
  unexpectedErrorResponse: (error, request) =>
    unexpectedApiErrorResponse('workflow', error, request),
});
