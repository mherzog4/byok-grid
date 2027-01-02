export const repositoryUrl = 'https://github.com/mherzog4/byok-table';
export const documentationUrl = `${repositoryUrl}#readme`;
export const licenseUrl = `${repositoryUrl}/blob/main/LICENSE`;
export const securityUrl = `${repositoryUrl}/blob/main/SECURITY.md`;
export const authorUrl = 'https://mattherzog.xyz';

export const marketingBasePath = '/byok-table';
export const canonicalSiteUrl = 'https://mattherzog.xyz/byok-table';
export const openGraphImageUrl = `${canonicalSiteUrl}/og.png`;

export const pageTitle =
  'Open-Source Clay Alternative on Your API Keys | BYOK Table';
export const pageDescription =
  'BYOK Table is a free, MIT-licensed Clay alternative for data enrichment. Build waterfalls and visual workflows, preview runs, and pay only your API providers.';
export const openGraphImageAlt =
  'BYOK Table: The open-source Clay alternative. Waterfall enrichment on your own API keys.';

export function siteUrl(): URL {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim();
  let value = canonicalSiteUrl;
  if (configured) {
    value =
      configured.startsWith('http://') || configured.startsWith('https://')
        ? configured
        : `https://${configured}`;
    const parsed = URL.parse(value);
    if (!parsed)
      throw new Error('Marketing site URL must be a valid HTTP URL.');
    if (parsed.pathname === '/' || parsed.pathname === '') {
      parsed.pathname = marketingBasePath;
      value = parsed.toString().replace(/\/$/u, '');
    }
  }

  const url = URL.parse(value);
  if (!url) throw new Error('Marketing site URL must be a valid HTTP URL.');
  return url;
}

export function absoluteSiteUrl(pathname: string): string {
  const base = siteUrl();
  const prefix = base.pathname.replace(/\/$/u, '');
  const suffix = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base.origin}${prefix}${suffix === '/' ? '' : suffix}`;
}
