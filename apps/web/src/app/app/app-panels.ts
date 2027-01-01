export const appPanels = [
  { id: 'columns', label: 'Add columns' },
  { id: 'insights', label: 'Quality and spend' },
  { id: 'assistant', label: 'Ask this table' },
  { id: 'import', label: 'Import data' },
  { id: 'destinations', label: 'Send data' },
  { id: 'automations', label: 'Automations' },
  { id: 'connections', label: 'Keys and connectors' },
  { id: 'settings', label: 'Schema and workspace' },
] as const;

export type AppPanelId = (typeof appPanels)[number]['id'];

export function resolveAppPanel(value: string | undefined): AppPanelId {
  return appPanels.find((panel) => panel.id === value)?.id ?? 'columns';
}
