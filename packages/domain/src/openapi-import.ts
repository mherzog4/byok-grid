/** One GET operation that fits a single-query-parameter HTTPS lookup column. */
export interface OpenApiLookupOperation {
  baseUrl: string;
  label: string;
  queryParameter: string;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Strip trailing slashes in linear time. `/\/+$/` is polynomial on slash runs. */
const stripTrailingSlashes = (value: string): string => {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end -= 1;
  return value.slice(0, end);
};

/**
 * Read an OpenAPI 3 (JSON) document and list the GET operations an HTTPS
 * lookup column can call: an absolute https server, no path parameters, and
 * at least one query parameter. Header/auth setup stays with the credential.
 */
export function listOpenApiLookupOperations(
  document: unknown
): OpenApiLookupOperation[] {
  if (!isObject(document) || !isObject(document.paths)) return [];
  const server = Array.isArray(document.servers)
    ? document.servers.find(isObject)
    : undefined;
  const serverUrl =
    typeof server?.url === 'string' ? stripTrailingSlashes(server.url) : '';
  if (!serverUrl.startsWith('https://')) return [];
  const refs =
    isObject(document.components) && isObject(document.components.parameters)
      ? document.components.parameters
      : {};
  const resolve = (parameter: unknown): Json | undefined => {
    if (!isObject(parameter)) return undefined;
    if (typeof parameter.$ref !== 'string') return parameter;
    const name = parameter.$ref.replace('#/components/parameters/', '');
    return isObject(refs[name]) ? refs[name] : undefined;
  };
  const operations: OpenApiLookupOperation[] = [];
  for (const [path, item] of Object.entries(document.paths)) {
    if (!isObject(item) || !isObject(item.get) || path.includes('{')) continue;
    const parameters = [
      ...(Array.isArray(item.parameters) ? item.parameters : []),
      ...(Array.isArray(item.get.parameters) ? item.get.parameters : []),
    ]
      .map(resolve)
      .filter(
        (parameter) =>
          parameter?.in === 'query' && typeof parameter.name === 'string'
      );
    if (parameters.length === 0) continue;
    const preferred =
      parameters.find((parameter) => parameter?.required === true) ??
      parameters[0]!;
    const summary =
      typeof item.get.summary === 'string'
        ? item.get.summary
        : typeof item.get.operationId === 'string'
          ? item.get.operationId
          : path;
    operations.push({
      baseUrl: `${serverUrl}${path}`,
      label: `GET ${path} · ${summary}`.slice(0, 160),
      queryParameter: String(preferred.name),
    });
  }
  return operations.slice(0, 200);
}
