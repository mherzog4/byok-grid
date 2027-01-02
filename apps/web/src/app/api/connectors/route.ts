import { listConnectorCatalog } from '@byok-table/connectors';

export function GET() {
  return Response.json(
    { connectors: listConnectorCatalog() },
    { headers: { 'cache-control': 'public, max-age=300' } }
  );
}
