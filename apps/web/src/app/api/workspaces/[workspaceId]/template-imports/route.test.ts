import {
  applySqliteTemplateImport,
  createSqliteEncryptedCredential,
  migrateSqliteDatabase,
  openSqliteDatabase,
  previewSqliteTemplateImport,
  users,
  workspaceMembers,
  workspaces,
  type SqliteDatabaseHandle,
} from '@byok-grid/db';
import { parseMasterKey } from '@byok-grid/security';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  byokGtmCredentialSelections,
  loadByokGtmTemplate,
} from '../../../../../lib/byok-gtm-template';
import {
  createTemplateImportApplyHandler,
  createTemplateImportPreviewHandler,
} from './handler';

const userId = '84000000-0000-4000-8000-000000008401';
const workspaceId = '84000000-0000-4000-8000-000000008402';
const secretSentinel = 'TEMPLATE_SECRET_SENTINEL_84';

describe('BYOK GTM template import routes', () => {
  let databasePath: string;
  let handle: SqliteDatabaseHandle;
  let masterKey: ReturnType<typeof parseMasterKey>;
  let hunterCredentialId: string;
  let openAICredentialId: string;

  beforeEach(async () => {
    databasePath = join(
      tmpdir(),
      `byok-grid-template-route-${randomUUID()}.sqlite`
    );
    handle = await openSqliteDatabase({ url: `file:${databasePath}` });
    await migrateSqliteDatabase(handle.db);
    await handle.db.insert(users).values({
      email: 'template-route@example.test',
      id: userId,
      name: 'Template Route Owner',
    });
    await handle.db.insert(workspaces).values({
      id: workspaceId,
      name: 'Template Route',
      slug: 'template-route',
    });
    await handle.db.insert(workspaceMembers).values({
      role: 'owner',
      userId,
      workspaceId,
    });
    masterKey = parseMasterKey(
      'template-route-v1',
      randomBytes(32).toString('base64')
    );
    hunterCredentialId = (
      await createSqliteEncryptedCredential(handle.db, {
        connectorId: 'hunter',
        masterKey,
        name: 'Hunter active',
        secret: { apiKey: secretSentinel },
        userId,
        workspaceId,
      })
    ).id;
    openAICredentialId = (
      await createSqliteEncryptedCredential(handle.db, {
        connectorId: 'openai',
        masterKey,
        name: 'OpenAI active',
        secret: { apiKey: secretSentinel },
        userId,
        workspaceId,
      })
    ).id;
  });

  afterEach(() => {
    masterKey.value.fill(0);
    handle.close();
    for (const suffix of ['', '-shm', '-wal']) {
      rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  it('authenticates, previews, and installs the committed bundle without secrets', async () => {
    const dependencies = routeDependencies(async () => ({ id: userId }));
    const previewPOST = createTemplateImportPreviewHandler(dependencies);
    const applyPOST = createTemplateImportApplyHandler(dependencies);
    const credentials = {
      hunter: hunterCredentialId,
      openai: openAICredentialId,
    };

    const previewResponse = await previewPOST(
      jsonRequest('http://localhost/preview', { credentials }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const preview = await previewResponse.json();

    expect(previewResponse.status).toBe(200);
    expect(preview).toMatchObject({
      name: 'BYOK GTM company qualification',
      ready: true,
      resources: { rows: 4, tables: 3, workflows: 1 },
    });
    expect(JSON.stringify(preview)).not.toContain(secretSentinel);

    const applyResponse = await applyPOST(
      jsonRequest('http://localhost/apply', {
        credentials,
        digest: preview.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const result = await applyResponse.json();

    expect(applyResponse.status).toBe(201);
    expect(result).toMatchObject({
      flow: {
        matched: { name: 'GTM Matched Companies' },
        rejected: { name: 'GTM Rejected Companies' },
        source: { name: 'GTM Sample Companies' },
      },
      workflow: { publishedVersion: null, state: 'draft' },
    });
    expect(JSON.stringify(result)).not.toContain(secretSentinel);
    expect(applyResponse.headers.get('cache-control')).toBe(
      'private, no-store'
    );

    const conflictResponse = await previewPOST(
      jsonRequest('http://localhost/preview', { credentials }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(conflictResponse.status).toBe(409);
    expect(JSON.stringify(await conflictResponse.json())).not.toContain(
      secretSentinel
    );
  });

  it('rejects unauthenticated and non-strict requests safely', async () => {
    const unauthenticated = createTemplateImportPreviewHandler(
      routeDependencies(async () => null)
    );
    const unauthenticatedResponse = await unauthenticated(
      jsonRequest('http://localhost/preview', {
        credentials: { hunter: null, openai: null },
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(unauthenticatedResponse.status).toBe(401);

    const outsider = createTemplateImportPreviewHandler(
      routeDependencies(async () => ({ id: randomUUID() }))
    );
    const outsiderResponse = await outsider(
      jsonRequest('http://localhost/preview', {
        credentials: { hunter: null, openai: null },
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(outsiderResponse.status).toBe(404);

    const dependencies = routeDependencies(async () => ({ id: userId }));
    const authenticated = createTemplateImportPreviewHandler(dependencies);
    const invalidResponse = await authenticated(
      jsonRequest('http://localhost/preview', {
        credentials: { hunter: null, openai: null },
        secret: secretSentinel,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(invalidResponse.status).toBe(422);
    expect(JSON.stringify(await invalidResponse.json())).not.toContain(
      secretSentinel
    );

    const incompletePreviewResponse = await authenticated(
      jsonRequest('http://localhost/preview', {
        credentials: { hunter: null, openai: null },
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const incompletePreview = await incompletePreviewResponse.json();
    const apply = createTemplateImportApplyHandler(dependencies);
    const validationResponse = await apply(
      jsonRequest('http://localhost/apply', {
        credentials: { hunter: null, openai: null },
        digest: incompletePreview.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(validationResponse.status).toBe(422);
    expect(JSON.stringify(await validationResponse.json())).not.toContain(
      secretSentinel
    );
  });

  function routeDependencies(
    getUser: (request: Request) => Promise<{ id: string } | null>
  ) {
    return {
      apply: applySqliteTemplateImport,
      bundle: loadByokGtmTemplate(),
      credentialSelections: byokGtmCredentialSelections,
      db: handle.db,
      getUser,
      preview: previewSqliteTemplateImport,
      unexpectedErrorResponse: () =>
        Response.json({ error: 'The request failed.' }, { status: 500 }),
    };
  }
});

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
}
