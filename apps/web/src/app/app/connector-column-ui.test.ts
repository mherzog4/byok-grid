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

  it('blocks runs with an accessible pinned-connector readiness warning', () => {
    const grid = readFileSync(join(appDirectory, 'grid-editor.tsx'), 'utf8');

    expect(grid).toContain('Run blocked:');
    expect(grid).toContain('id={`column-readiness-${column.id}`}');
    expect(grid).toContain('aria-describedby={');
    expect(grid).toContain('!column.readiness.ready');
  });

  it('keeps older run evidence reachable through an accessible load-more control', () => {
    const grid = readFileSync(join(appDirectory, 'grid-editor.tsx'), 'utf8');

    expect(grid).toContain('?${query}`');
    expect(grid).toContain("'Load more'");
    expect(grid).toContain('type="button"');
    expect(grid).toContain('aria-busy={loadingMoreHistory === cellKey}');
    expect(grid).toContain('/runs/${run.runId}/evidence`');
  });
});
