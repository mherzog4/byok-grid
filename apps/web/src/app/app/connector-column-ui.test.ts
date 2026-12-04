import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appDirectory = dirname(fileURLToPath(import.meta.url));

describe('connector column catalog UI', () => {
  it('links the HTTP catalog action to the rendered HTTP column form and route', () => {
    const page = readFileSync(join(appDirectory, 'page.tsx'), 'utf8');
    const catalog = readFileSync(
      join(appDirectory, 'connector-column-form.tsx'),
      'utf8'
    );
    const httpForm = readFileSync(
      join(appDirectory, 'enrichment-column-form.tsx'),
      'utf8'
    );

    expect(page).toContain('<EnrichmentColumnForm');
    expect(catalog).toContain('href="#http-column-form"');
    expect(httpForm).toContain('id="http-column-form"');
    expect(httpForm).toContain('/columns/http`');
  });
});
