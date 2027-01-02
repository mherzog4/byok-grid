import * as Alchemy from 'alchemy';
import { Stack } from 'alchemy/Stack';
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import { productionDomainForStage } from './stage.mjs';

export default Alchemy.Stack(
  'ByokTableMarketing',
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const stack = yield* Stack;
    const domain = productionDomainForStage(
      stack.stage,
      process.env.BYOK_GRID_MARKETING_DOMAIN
    );
    const site = yield* Cloudflare.Website.StaticSite('MarketingSite', {
      command: 'npm run build',
      cwd: 'apps/marketing',
      outdir: 'out',
      env: {
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? '',
        NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL:
          process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ?? '',
      },
      dev: { host: '127.0.0.1', port: 8788, strictPort: true },
      assets: {
        htmlHandling: 'auto-trailing-slash',
        notFoundHandling: '404-page',
      },
      domain: domain ?? null,
      workersDev: domain === undefined,
    });

    return { url: site.url };
  })
);
