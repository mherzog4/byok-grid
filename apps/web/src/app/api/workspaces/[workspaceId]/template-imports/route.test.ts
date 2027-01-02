import {
  applySqliteTemplateImport,
  createSqliteEncryptedCredential,
  credentials,
  migrateSqliteDatabase,
  openSqliteDatabase,
  revokeSqliteCredential,
  templateInstallations,
  users,
  workerHeartbeats,
  workspaceMembers,
  workspaces,
  type SqliteDatabaseHandle,
} from '@byok-table/db';
import { parseMasterKey } from '@byok-table/security';
import { eq } from 'drizzle-orm';
import { randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  byokGtmCredentialSelections,
  loadByokGtmTemplate,
  previewByokGtmTemplateImport,
  requireByokGtmTemplateReadiness,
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
    const now = new Date();
    await handle.db.insert(workerHeartbeats).values({
      kind: 'workflow',
      observedAt: now,
      startedAt: now,
      workerId: 'template-route-worker',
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
    expect(preview.unresolvedRequirements).toEqual([]);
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

    const installedPreviewResponse = await previewPOST(
      jsonRequest('http://localhost/preview', { credentials }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const installedPreview = await installedPreviewResponse.json();
    expect(installedPreviewResponse.status).toBe(200);
    expect(installedPreview).toMatchObject({ ready: false });
    expect(installedPreview.unresolvedRequirements.join(' ')).toMatch(
      /already exists/i
    );
    expect(JSON.stringify(installedPreview)).not.toContain(secretSentinel);

    await handle.db.delete(workerHeartbeats);
    const replayResponse = await applyPOST(
      jsonRequest('http://localhost/apply', {
        credentials,
        digest: preview.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(replayResponse.status).toBe(201);
    expect(await replayResponse.json()).toEqual(result);
  });

  it('replays safely after a lost response and rejects credentials B with digest A', async () => {
    const dependencies = routeDependencies(async () => ({ id: userId }));
    const previewPOST = createTemplateImportPreviewHandler(dependencies);
    const applyPOST = createTemplateImportApplyHandler(dependencies);
    const credentialsA = {
      hunter: hunterCredentialId,
      openai: openAICredentialId,
    };
    const previewResponse = await previewPOST(
      jsonRequest('http://localhost/preview', { credentials: credentialsA }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const previewA = await previewResponse.json();

    const lostResponse = await applyPOST(
      jsonRequest('http://localhost/apply', {
        credentials: credentialsA,
        digest: previewA.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(lostResponse.status).toBe(201);

    const alternateHunter = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'hunter',
      masterKey,
      name: 'Hunter alternate',
      secret: { apiKey: 'hunter-alternate' },
      userId,
      workspaceId,
    });
    const alternateOpenAi = await createSqliteEncryptedCredential(handle.db, {
      connectorId: 'openai',
      masterKey,
      name: 'OpenAI alternate',
      secret: { apiKey: 'openai-alternate' },
      userId,
      workspaceId,
    });
    const credentialsB = {
      hunter: alternateHunter.id,
      openai: alternateOpenAi.id,
    };
    await revokeSqliteCredential(handle.db, {
      credentialId: hunterCredentialId,
      userId,
      workspaceId,
    });
    await handle.db
      .delete(credentials)
      .where(eq(credentials.id, openAICredentialId));
    await handle.client.execute('pragma query_only = on');
    const changedPreviewResponse = await previewPOST(
      jsonRequest('http://localhost/preview', { credentials: credentialsB }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(changedPreviewResponse.status).toBe(200);
    expect(await changedPreviewResponse.json()).toMatchObject({ ready: false });

    const changedApplyResponse = await applyPOST(
      jsonRequest('http://localhost/apply', {
        credentials: credentialsB,
        digest: previewA.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(changedApplyResponse.status).toBe(409);

    const replayResponse = await applyPOST(
      jsonRequest('http://localhost/apply', {
        credentials: credentialsA,
        digest: previewA.digest,
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    expect(replayResponse.status).toBe(201);
    expect(await handle.db.select().from(templateInstallations)).toHaveLength(
      1
    );
    await handle.client.execute('pragma query_only = off');
  });

  it('returns a non-throwing unready preview when no workflow worker is active', async () => {
    await handle.db.delete(workerHeartbeats);
    const previewPOST = createTemplateImportPreviewHandler(
      routeDependencies(async () => ({ id: userId }))
    );
    const response = await previewPOST(
      jsonRequest('http://localhost/preview', {
        credentials: {
          hunter: hunterCredentialId,
          openai: openAICredentialId,
        },
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    const preview = await response.json();

    expect(response.status).toBe(200);
    expect(preview.ready).toBe(false);
    expect(preview.unresolvedRequirements.join(' ')).toMatch(
      /worker_unavailable/i
    );
  });

  it.each([
    ['empty', ''],
    ['whitespace', '   '],
  ])(
    'rejects %s credential IDs consistently in preview and apply',
    async (_name, invalidCredentialId) => {
      const dependencies = routeDependencies(async () => ({ id: userId }));
      const credentials = {
        hunter: invalidCredentialId,
        openai: openAICredentialId,
      };
      const previewResponse = await createTemplateImportPreviewHandler(
        dependencies
      )(jsonRequest('http://localhost/preview', { credentials }), {
        params: Promise.resolve({ workspaceId }),
      });
      const applyResponse = await createTemplateImportApplyHandler(
        dependencies
      )(
        jsonRequest('http://localhost/apply', {
          credentials,
          digest: 'a'.repeat(64),
        }),
        { params: Promise.resolve({ workspaceId }) }
      );

      expect(previewResponse.status).toBe(422);
      expect(applyResponse.status).toBe(422);
    }
  );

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
      apply: async (
        db: Parameters<typeof applySqliteTemplateImport>[0],
        input: Parameters<typeof applySqliteTemplateImport>[1]
      ) => {
        await requireByokGtmTemplateReadiness(db, input);
        return applySqliteTemplateImport(db, input);
      },
      bundle: loadByokGtmTemplate(),
      credentialSelections: byokGtmCredentialSelections,
      db: handle.db,
      getUser,
      preview: previewByokGtmTemplateImport,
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
