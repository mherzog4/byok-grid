import * as Alchemy from 'alchemy';
import { Stack } from 'alchemy/Stack';
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { productionDomainForStage } from './stage.mjs';

const state = Layer.unwrap(
  Effect.map(Alchemy.AlchemyContext, ({ dev }) =>
    dev ? Alchemy.localState() : Cloudflare.state()
  )
);

export default Alchemy.Stack(
  'ByokGridMarketing',
  {
    providers: Cloudflare.providers(),
    state,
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
      dev: { host: '127.0.0.1', port: 8788, strictPort: true },
      assets: {
        htmlHandling: 'auto-trailing-slash',
        notFoundHandling: '404-page',
      },
      ...(domain === undefined
        ? { workersDev: true }
        : { domain, workersDev: false }),
    });

    return { url: site.url };
  })
);
