export const repositoryUrl = 'https://github.com/mherzog4/byok-grid';
export const documentationUrl = `${repositoryUrl}#local-development`;
export const licenseUrl = `${repositoryUrl}/blob/main/LICENSE`;

export function siteUrl(): URL {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim();
  let value = 'https://byok-grid.vercel.app';
  if (configured) {
    value =
      configured.startsWith('http://') || configured.startsWith('https://')
        ? configured
        : `https://${configured}`;
  }

  const url = URL.parse(value);
  if (!url) throw new Error('Marketing site URL must be a valid HTTP URL.');
  return url;
}
