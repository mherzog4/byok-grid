import { listConnectorCatalog } from '@byok-grid/connectors';

export function GET() {
  return Response.json(
    { connectors: listConnectorCatalog() },
    { headers: { 'cache-control': 'public, max-age=300' } }
  );
}
