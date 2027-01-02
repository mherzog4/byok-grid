import {
  ensureSqlitePersonalWorkspace,
  getSqliteGridSnapshot,
  latestSqliteWorkerHeartbeat,
  listSqliteConnectorColumnIdentities,
  listSqliteCredentialMetadata,
  listSqliteIngestionEndpoints,
  listSqliteSources,
  listSqliteWorkspaceConnectorRevocations,
  listSqliteUserWorkspaces,
  listSqliteWebhookDestinations,
  listSqliteWritebackDestinations,
  listSqliteArchivedTableColumns,
  listSqliteArchivedWorkspaceTables,
  listSqliteCsvImports,
  listSqliteConnectorInstalls,
  listSqliteProviderSpend,
  listSqliteSavedGridViews,
  listSqliteWorkflows,
  listSqliteWorkspaceTables,
  previewSqliteWorkspacePurge,
} from '@byok-table/db';
import {
  listConnectorCapabilities,
  loadSandboxConnectorRegistry,
  summarizeInstalledSandboxConnectors,
} from '@byok-table/connectors';
import {
  projectConnectorColumnReadiness,
  projectConnectorReadiness,
} from '@/lib/connector-readiness';
import { getLocalOwner } from '@/lib/local-owner';
import { sqliteDb } from '@/lib/sqlite-database';
import { SourcePanel } from './source-panel';
import { CredentialPanel } from './credential-panel';
import { EnrichmentColumnForm } from './enrichment-column-form';
import { ConnectorColumnForm } from './connector-column-form';
import { ConnectorTrustPanel } from './connector-trust-panel';
import { GridEditor } from './grid-editor';
import { IngestionPanel } from './ingestion-panel';
import { TableManager } from './table-manager';
import { WorkflowPanel } from './workflow-panel';
import { WebhookPanel } from './webhook-panel';
import { WritebackPanel } from './writeback-panel';
import { WorkspaceSwitcher } from './workspace-switcher';
import { CsvImportPanel } from './csv-import-panel';
import { FormulaColumnForm } from './formula-column-form';
import { SavedViewPanel } from './saved-view-panel';
import { SchemaLifecyclePanel } from './schema-lifecycle-panel';
import { WaterfallColumnForm } from './waterfall-column-form';
import { WorkspacePurgePanel } from './workspace-purge-panel';
import { appPanels, resolveAppPanel } from './app-panels';
import { InsightsPanel } from './insights-panel';
import { ColumnSettingsForm } from './column-settings-form';
import { AssistantPanel } from './assistant-panel';
import { MarketplacePanel } from './marketplace-panel';

export default async function AppPage({
  searchParams,
}: {
  searchParams: Promise<{
    connector?: string;
    edit?: string;
    panel?: string;
    row?: string;
    search?: string;
    table?: string;
    view?: string;
    workspace?: string;
  }>;
}) {
  const user = await getLocalOwner();

  const ensured = await ensureSqlitePersonalWorkspace(sqliteDb, {
    id: user.id,
    name: user.name,
  });
  const workspaces = await listSqliteUserWorkspaces(sqliteDb, user.id);
  const requested = await searchParams;
  const workspace =
    workspaces.find((item) => item.id === requested.workspace) ??
    workspaces.find((item) => item.id === ensured.id) ??
    ensured;
  const tables = await listSqliteWorkspaceTables(sqliteDb, {
    userId: user.id,
    workspaceId: workspace.id,
  });
  const table = tables.find((item) => item.id === requested.table) ?? tables[0];
  if (!table) throw new Error('The workspace does not have a starter table.');
  const panel = resolveAppPanel(requested.panel);
  const tableScope = {
    tableId: table.id,
    userId: user.id,
    workspaceId: workspace.id,
  };
  const workspaceScope = { userId: user.id, workspaceId: workspace.id };
  const [
    credentials,
    grid,
    connectorColumnIdentities,
    ingestionEndpoints,
    revocations,
    sources,
    webhookDestinations,
    workerHeartbeat,
    communityWorkerHeartbeat,
    writebackDestinations,
    workflows,
    csvImports,
    savedViews,
    archivedColumns,
    archivedTables,
    purgePreview,
    providerSpend,
  ] = await Promise.all([
    listSqliteCredentialMetadata(sqliteDb, {
      userId: user.id,
      workspaceId: workspace.id,
    }),
    getSqliteGridSnapshot(sqliteDb, tableScope, {
      ...(requested.search ? { searchQuery: requested.search } : {}),
      ...(requested.view ? { viewId: requested.view } : {}),
    }),
    listSqliteConnectorColumnIdentities(sqliteDb, {
      tableId: table.id,
      userId: user.id,
      workspaceId: workspace.id,
    }),
    listSqliteIngestionEndpoints(sqliteDb, {
      tableId: table.id,
      userId: user.id,
      workspaceId: workspace.id,
    }),
    listSqliteWorkspaceConnectorRevocations(sqliteDb, {
      userId: user.id,
      workspaceId: workspace.id,
    }),
    listSqliteSources(sqliteDb, {
      tableId: table.id,
      userId: user.id,
      workspaceId: workspace.id,
    }),
    listSqliteWebhookDestinations(sqliteDb, {
      tableId: table.id,
      userId: user.id,
      workspaceId: workspace.id,
    }),
    latestSqliteWorkerHeartbeat(sqliteDb),
    latestSqliteWorkerHeartbeat(sqliteDb, 'community'),
    listSqliteWritebackDestinations(sqliteDb, {
      tableId: table.id,
      userId: user.id,
      workspaceId: workspace.id,
    }),
    listSqliteWorkflows(sqliteDb, workspaceScope),
    listSqliteCsvImports(sqliteDb, tableScope),
    listSqliteSavedGridViews(sqliteDb, tableScope),
    // ponytail: schema-manager-only lists; viewers get an empty archive tab.
    listSqliteArchivedTableColumns(sqliteDb, tableScope).catch(() => []),
    listSqliteArchivedWorkspaceTables(sqliteDb, workspaceScope).catch(() => []),
    panel === 'settings'
      ? previewSqliteWorkspacePurge(sqliteDb, workspaceScope).catch(() => null)
      : null,
    panel === 'insights'
      ? listSqliteProviderSpend(sqliteDb, workspaceScope)
      : [],
  ]);
  const sandboxConnectors = loadSandboxConnectorRegistry();
  const installedConnectors =
    summarizeInstalledSandboxConnectors(sandboxConnectors);
  const workspaceInstalls = await listSqliteConnectorInstalls(sqliteDb, {
    userId: user.id,
    workspaceId: workspace.id,
  }).catch(() => [] as string[]);
  const communityIds = new Set(
    installedConnectors.map((connector) => connector.id)
  );
  // Community connectors appear only after a workspace admin installs them.
  const connectors = listConnectorCapabilities(sandboxConnectors).filter(
    (connector) =>
      !communityIds.has(connector.id) ||
      workspaceInstalls.includes(connector.id)
  );
  const communityRegistrySha256 =
    sandboxConnectors.find(({ registrySha256 }) => registrySha256 !== null)
      ?.registrySha256 ?? null;
  const connectorReadiness = projectConnectorReadiness({
    capabilities: connectors,
    communityConnectors: sandboxConnectors,
    communityWorkerHeartbeat,
    credentials,
    expectedCommunityRegistrySha256: communityRegistrySha256,
    now: new Date(),
    revocations,
    sourceColumnCount: grid.columns.filter(
      (column) => column.kind !== 'function'
    ).length,
    workerHeartbeat,
  });
  const columnReadiness = projectConnectorColumnReadiness({
    columns: connectorColumnIdentities,
    communityConnectors: sandboxConnectors,
    communityWorkerHeartbeat,
    credentials,
    now: new Date(),
    revocations,
    workerHeartbeat,
  });
  const gridWithReadiness = {
    ...grid,
    columns: grid.columns.map((column) => {
      const readiness = columnReadiness.find(
        (item) => item.columnId === column.id
      );
      return readiness ? { ...column, readiness } : column;
    }),
  };
  const credentialConnectors = [
    ...builtInCredentialConnectors,
    ...sandboxConnectors.flatMap((connector) =>
      connector.catalog && connector.credentialForm
        ? [
            {
              credentialFields: connector.credentialForm.fields,
              credentialName: connector.manifest.credentialName,
              displayName: connector.manifest.displayName,
              id: connector.manifest.id,
            },
          ]
        : []
    ),
  ];

  const panelHref = (id: string) => {
    const query = new URLSearchParams({
      panel: id,
      table: table.id,
      workspace: workspace.id,
    });
    if (grid.activeView) query.set('view', grid.activeView.id);
    return `/app?${query.toString()}`;
  };

  return (
    <main className="app-page sqlite-app-page app-shell">
      <aside aria-label="Workspace navigation" className="app-sidebar">
        <header className="app-sidebar-header">
          <div className="brand-mark">B</div>
          <div>
            <p className="eyebrow">LOCAL WORKSPACE</p>
            <h1>{workspace.name}</h1>
          </div>
        </header>
        <WorkspaceSwitcher
          currentWorkspaceId={workspace.id}
          workspaces={workspaces}
        />
        <nav aria-label="Tables" className="app-sidebar-section">
          <p className="eyebrow">TABLES</p>
          <ul>
            {tables.map((item) => (
              <li key={item.id}>
                <a
                  aria-current={item.id === table.id ? 'page' : undefined}
                  href={`/app?workspace=${encodeURIComponent(workspace.id)}&table=${encodeURIComponent(item.id)}`}
                >
                  {item.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Tools" className="app-sidebar-section">
          <p className="eyebrow">TOOLS</p>
          <ul>
            {appPanels.map((item) => (
              <li key={item.id}>
                <a
                  aria-current={item.id === panel ? 'page' : undefined}
                  href={panelHref(item.id)}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <section aria-label="Table" className="app-main">
        <TableManager
          currentTable={table}
          tables={tables}
          workspaceId={workspace.id}
        />
        <SavedViewPanel
          activeViewId={grid.activeView?.id ?? null}
          columns={grid.columns}
          tableId={table.id}
          views={savedViews}
          workspaceId={workspace.id}
        />
        <GridEditor
          focusedRowId={requested.row}
          initial={gridWithReadiness}
          webhookDestinations={webhookDestinations}
          writebackDestinations={writebackDestinations}
        />
      </section>

      <aside
        aria-label={appPanels.find((item) => item.id === panel)?.label}
        className="app-rail"
      >
        {panel === 'columns' && (
          <>
            <details className="column-catalog" open={!requested.connector}>
              <summary>Column catalog</summary>
              <p className="muted">
                Install more community connectors in Keys and connectors →
                Marketplace.
              </p>
              <ul>
                {connectors
                  .filter((connector) => connector.id !== 'http')
                  .flatMap((connector) =>
                    connector.actions.map((action) => (
                      <li key={`${connector.id}:${action.id}`}>
                        <a
                          href={`/app?workspace=${encodeURIComponent(workspace.id)}&table=${encodeURIComponent(table.id)}&panel=columns&connector=${encodeURIComponent(`${connector.id}:${action.id}`)}`}
                        >
                          <strong>{connector.displayName}</strong> ·{' '}
                          {action.name}
                        </a>
                        <small>
                          {(() => {
                            const community = installedConnectors.find(
                              (item) => item.id === connector.id
                            );
                            return community
                              ? `Community v${community.version} · ${
                                  community.publisherKeyIds.length
                                    ? `signed by ${community.publisherKeyIds.join(', ')}`
                                    : 'unsigned'
                                } · sha ${community.artifactSha256.slice(0, 12)}`
                              : 'Built in';
                          })()}
                          {' · '}
                          {connector.credentialRequired
                            ? 'Needs a key'
                            : 'No key needed'}
                          {' · '}
                          {action.description}
                        </small>
                      </li>
                    ))
                  )}
              </ul>
            </details>
            <ColumnSettingsForm
              columns={grid.columns}
              initialColumnId={requested.edit}
              key={requested.edit ?? 'none'}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <ConnectorColumnForm
              columns={grid.columns}
              connectors={connectors}
              initialSelection={requested.connector}
              key={requested.connector ?? 'default'}
              credentials={credentials}
              readiness={connectorReadiness}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <FormulaColumnForm
              columns={grid.columns}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <EnrichmentColumnForm
              columns={grid.columns}
              credentials={credentials}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <WaterfallColumnForm
              columns={grid.columns}
              credentials={credentials}
              tableId={table.id}
              workspaceId={workspace.id}
            />
          </>
        )}
        {panel === 'assistant' && (
          <AssistantPanel
            credentials={credentials}
            localModelAvailable={connectors.some(
              (connector) => connector.id === 'local_model'
            )}
            tableId={table.id}
            workspaceId={workspace.id}
          />
        )}
        {panel === 'insights' && (
          <InsightsPanel
            columns={grid.columns}
            initialSpend={providerSpend}
            tableId={table.id}
            workspaceId={workspace.id}
          />
        )}
        {panel === 'import' && (
          <>
            <CsvImportPanel
              initial={csvImports}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <SourcePanel
              credentials={credentials}
              initial={sources}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <IngestionPanel
              initial={ingestionEndpoints}
              tableId={table.id}
              workspaceId={workspace.id}
            />
          </>
        )}
        {panel === 'destinations' && (
          <>
            <WritebackPanel
              columns={grid.columns}
              credentials={credentials}
              initial={writebackDestinations}
              tableId={table.id}
              workspaceId={workspace.id}
            />
            <WebhookPanel
              credentials={credentials}
              initial={webhookDestinations}
              tableId={table.id}
              workspaceId={workspace.id}
            />
          </>
        )}
        {panel === 'automations' && (
          <WorkflowPanel
            credentials={credentials}
            initialWorkflows={workflows}
            readiness={connectorReadiness}
            resources={{
              columns: grid.columns.map((column) => ({
                id: column.id,
                kind: column.kind,
                name: column.name,
                tableId: table.id,
                valueType: column.valueType,
              })),
              tables,
              webhookDestinations,
            }}
            tables={tables}
            workspaceId={workspace.id}
          />
        )}
        {panel === 'connections' && (
          <>
            <CredentialPanel
              connectors={credentialConnectors}
              initial={credentials}
              workspaceId={workspace.id}
            />
            <MarketplacePanel
              available={installedConnectors.filter(
                (connector) => connector.catalog
              )}
              initialInstalled={workspaceInstalls}
              workspaceId={workspace.id}
            />
            <ConnectorTrustPanel
              initialRevocations={revocations}
              installed={installedConnectors}
              workspaceId={workspace.id}
            />
          </>
        )}
        {panel === 'settings' && (
          <>
            <SchemaLifecyclePanel
              archivedColumns={archivedColumns}
              archivedTables={archivedTables}
              columns={grid.columns}
              currentTable={table}
              workspaceId={workspace.id}
            />
            {purgePreview && (
              <WorkspacePurgePanel
                initial={purgePreview}
                workspaceId={workspace.id}
              />
            )}
          </>
        )}
      </aside>
    </main>
  );
}

const builtInCredentialConnectors = [
  { credentialName: 'API key', displayName: 'Hunter', id: 'hunter' },
  { credentialName: 'API key', displayName: 'OpenAI', id: 'openai' },
  { credentialName: 'API key', displayName: 'Anthropic', id: 'anthropic' },
  { credentialName: 'API key', displayName: 'OpenRouter', id: 'openrouter' },
  { credentialName: 'Access token', displayName: 'HubSpot', id: 'hubspot' },
  {
    credentialName: 'HTTP credential',
    displayName: 'Generic HTTP',
    id: 'http',
  },
  {
    credentialName: 'Signing secret',
    displayName: 'Webhook signing',
    id: 'webhook',
  },
] as const;
