import {
  SqliteTemplateAccessError,
  SqliteTemplateConflictError,
  SqliteTemplateValidationError,
  type SqliteDatabase,
  type SqliteTemplateImportPreview,
  type SqliteTemplateImportResult,
} from '@byok-table/db';
import {
  templateCredentialSelectionSchema,
  type TemplateBundle,
} from '@byok-table/domain';
import { z } from 'zod';
import { readApiJsonBody } from '../../../../../lib/request-body';

const credentialSelectionSchema = z.strictObject({
  hunter: templateCredentialSelectionSchema,
  openai: templateCredentialSelectionSchema,
});
const previewRequestSchema = z.strictObject({
  credentials: credentialSelectionSchema,
});
const applyRequestSchema = previewRequestSchema.extend({
  digest: z.string().regex(/^[0-9a-f]{64}$/u),
});

interface RouteContext {
  params: Promise<{ workspaceId: string }>;
}

interface TemplateImportDependencies {
  apply: (
    db: SqliteDatabase,
    input: {
      readonly bundle: unknown;
      readonly credentialSelections: Readonly<Record<string, string | null>>;
      readonly digest: string;
      readonly userId: string;
      readonly workspaceId: string;
    }
  ) => Promise<SqliteTemplateImportResult>;
  bundle: TemplateBundle;
  credentialSelections: (input: {
    readonly hunter: string | null;
    readonly openai: string | null;
  }) => Readonly<Record<string, string | null>>;
  db: SqliteDatabase;
  getUser: (request: Request) => Promise<{ id: string } | null>;
  preview: (
    db: SqliteDatabase,
    input: {
      readonly bundle: unknown;
      readonly credentialSelections: Readonly<Record<string, string | null>>;
      readonly userId: string;
      readonly workspaceId: string;
    }
  ) => Promise<SqliteTemplateImportPreview>;
  unexpectedErrorResponse: (error: unknown, request: Request) => Response;
}

/** Creates the authenticated BYOK GTM template preview route. */
export function createTemplateImportPreviewHandler(
  dependencies: TemplateImportDependencies
) {
  return async function POST(request: Request, context: RouteContext) {
    const user = await dependencies.getUser(request);
    if (!user) return unauthorizedResponse();

    try {
      const rawBody = await readApiJsonBody(request, 2_048);
      if (rawBody instanceof Response) return rawBody;
      const body = previewRequestSchema.parse(rawBody);
      const { workspaceId } = await context.params;
      const preview = await dependencies.preview(dependencies.db, {
        bundle: dependencies.bundle,
        credentialSelections: dependencies.credentialSelections(
          body.credentials
        ),
        userId: user.id,
        workspaceId,
      });
      return privateJson(preview);
    } catch (error) {
      return templateImportErrorResponse(error, request, dependencies);
    }
  };
}

/** Creates the authenticated BYOK GTM template apply route. */
export function createTemplateImportApplyHandler(
  dependencies: TemplateImportDependencies
) {
  return async function POST(request: Request, context: RouteContext) {
    const user = await dependencies.getUser(request);
    if (!user) return unauthorizedResponse();

    try {
      const rawBody = await readApiJsonBody(request, 2_048);
      if (rawBody instanceof Response) return rawBody;
      const body = applyRequestSchema.parse(rawBody);
      const { workspaceId } = await context.params;
      const result = await dependencies.apply(dependencies.db, {
        bundle: dependencies.bundle,
        credentialSelections: dependencies.credentialSelections(
          body.credentials
        ),
        digest: body.digest,
        userId: user.id,
        workspaceId,
      });
      return privateJson(result, 201);
    } catch (error) {
      return templateImportErrorResponse(error, request, dependencies);
    }
  };
}

function templateImportErrorResponse(
  error: unknown,
  request: Request,
  dependencies: TemplateImportDependencies
): Response {
  if (error instanceof SqliteTemplateAccessError) {
    return privateJson({ error: 'Not found.' }, 404);
  }
  if (error instanceof SqliteTemplateConflictError) {
    return privateJson({ error: error.message }, 409);
  }
  if (
    error instanceof SqliteTemplateValidationError ||
    error instanceof z.ZodError
  ) {
    return privateJson(
      {
        error:
          error instanceof z.ZodError
            ? 'The template request is invalid.'
            : error.message,
      },
      422
    );
  }
  return dependencies.unexpectedErrorResponse(error, request);
}

function unauthorizedResponse(): Response {
  return privateJson({ error: 'Unauthorized.' }, 401);
}

function privateJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    headers: { 'cache-control': 'private, no-store' },
    status,
  });
}
