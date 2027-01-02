import type { MetadataRoute } from 'next';
import { canonicalSiteUrl, siteUrl } from '@/lib/site';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      changeFrequency: 'weekly',
      lastModified: new Date('2027-01-01T00:00:00Z'),
      priority: 1,
      url: siteUrl().toString().replace(/\/$/u, '') || canonicalSiteUrl,
    },
  ];
}
