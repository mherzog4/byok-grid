import { getApiUser } from '@/lib/grid-api';
import { unexpectedApiErrorResponse } from '@/lib/request-correlation';
import { sqliteDb } from '@/lib/sqlite-database';
import { createRunEvidenceHandler } from './handler';

export const GET = createRunEvidenceHandler({
  db: sqliteDb,
  getUser: getApiUser,
  unexpectedError: (error, request) =>
    unexpectedApiErrorResponse('grid', error, request),
});
