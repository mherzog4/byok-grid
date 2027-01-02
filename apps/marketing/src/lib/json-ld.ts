import {
  authorUrl,
  licenseUrl,
  pageDescription,
  repositoryUrl,
  siteUrl,
} from '@/lib/site';

const canonicalSiteUrl = siteUrl().toString().replace(/\/$/u, '');

export const faqEntries = [
  {
    answer:
      "Waterfall enrichment tries your data providers in the order you choose and stops at the first match. In BYOK Table, a waterfall chains 2 to 10 HTTP providers. If a provider finds no match, the next one runs. Rate limits retry the current provider, while invalid input or provider errors stop the run. You can see each provider's hit rate and reorder providers for future runs.",
    question: 'What is waterfall enrichment, and how does it work?',
  },
  {
    answer:
      'BYOK Table is free, and you pay your data and AI providers directly at their own rates. You need an account and credentials for each provider you want to use, since no provider data is bundled. BYOK Table adds no platform credits, Actions, or per-row markup. You can start with the built-in demo data before adding any keys.',
    question:
      'How much does it cost if I use my own API keys, and do I need separate accounts with each data provider?',
  },
  {
    answer:
      "Enrichment runs manually unless you opt in to reruns when input columns change. Test on 5 rows, preview bulk runs, and use 'Only run if' conditions to skip rows before any provider call. Set daily or monthly request and token limits for each provider; these limit usage counts, not dollar amounts. You can also cancel remaining work during a run.",
    question:
      'How can I keep an accidental re-run from burning through my budget?',
  },
  {
    answer:
      "No. Run BYOK Table on your own computer with Node.js 24.19 and npm 12. After cloning, npm install and npm run quickstart start the app and worker, create a local SQLite database, and add demo data. You don't need an account. Docker Compose and a Kubernetes Helm chart are optional if you want to host it elsewhere.",
    question: 'Do I need Docker or a server to run it myself?',
  },
  {
    answer:
      "BYOK Table already includes an editable grid, waterfall retries, and a visual workflow editor, so you don't have to write or maintain those yourself. Workers record runs in SQLite and the run history survives restarts, so you can inspect a failed cell instead of searching terminal logs. It's MIT-licensed, and your coding agent can still work with the same tables through MCP or the CLI.",
    question:
      'Why use this instead of building and maintaining my own enrichment scripts?',
  },
  {
    answer:
      "BYOK Table runs bulk enrichment through background workers and imports CSV files up to 50 MiB. The grid loads rows a page at a time. There are no published throughput benchmarks yet, so start with a sample before running a large account list, and account for your providers' rate limits and any request and token limits you've set.",
    question: 'Can it handle thousands of accounts in one run?',
  },
  {
    answer:
      "Yes, you can fork and modify the whole repository under the MIT license. BYOK Table doesn't require a particular data or AI provider. You choose which credentials to add and can revoke them, connect another HTTPS JSON endpoint, or write a connector with the SDK. Your data stays in your SQLite database, and you can export any table or saved view to CSV.",
    question: 'Can I fork and modify it, and am I locked in to any provider?',
  },
  {
    answer:
      "BYOK Table is a single-user workspace with no built-in sign-in or multi-user accounts, so it isn't designed for team sharing. HubSpot contacts are the only native CRM integration: you can sync contacts and write mapped columns back. For other systems, use HTTPS lookups, signed webhooks, the push ingestion endpoint, or the optional Airbyte destination.",
    question: 'Can my team share it, and which CRMs does it work with?',
  },
] as const;

export const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@id': `${canonicalSiteUrl}#software`,
      '@type': 'SoftwareApplication',
      applicationCategory: 'BusinessApplication',
      author: {
        '@type': 'Person',
        name: 'Matt Herzog',
        url: authorUrl,
      },
      codeRepository: repositoryUrl,
      description: pageDescription,
      isAccessibleForFree: true,
      license: licenseUrl,
      name: 'BYOK Table',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      operatingSystem: 'Node.js 24.19 (macOS, Linux, Windows)',
      url: canonicalSiteUrl,
    },
    {
      '@id': `${canonicalSiteUrl}#faq`,
      '@type': 'FAQPage',
      mainEntity: faqEntries.map((entry) => ({
        '@type': 'Question',
        acceptedAnswer: {
          '@type': 'Answer',
          text: entry.answer,
        },
        name: entry.question,
      })),
    },
  ],
} as const;
