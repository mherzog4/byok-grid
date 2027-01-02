import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { LandingAnalytics } from '@/components/landing-analytics';
import { jsonLd } from '@/lib/json-ld';
import {
  openGraphImageAlt,
  pageDescription,
  pageTitle,
  repositoryUrl,
  siteUrl,
} from '@/lib/site';
import './globals.css';

const geistSans = Geist({
  display: 'swap',
  subsets: ['latin'],
  variable: '--font-geist-sans',
});

const geistMono = Geist_Mono({
  display: 'swap',
  subsets: ['latin'],
  variable: '--font-geist-mono',
});

const canonicalSiteUrl = siteUrl().toString().replace(/\/$/u, '');
const openGraphImageUrl = `${canonicalSiteUrl}/og.png`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl().origin),
  title: pageTitle,
  description: pageDescription,
  alternates: { canonical: canonicalSiteUrl },
  robots: {
    follow: true,
    index: true,
  },
  openGraph: {
    description: pageDescription,
    images: [
      {
        alt: openGraphImageAlt,
        height: 630,
        type: 'image/png',
        url: openGraphImageUrl,
        width: 1200,
      },
    ],
    siteName: 'BYOK Table',
    title: pageTitle,
    type: 'website',
    url: canonicalSiteUrl,
  },
  twitter: {
    card: 'summary_large_image',
    description: pageDescription,
    images: [
      {
        alt: openGraphImageAlt,
        url: openGraphImageUrl,
      },
    ],
    title: pageTitle,
  },
  other: {
    'source-code': repositoryUrl,
  },
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#141414',
};

const motionBootScript = `try{if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches&&"IntersectionObserver" in window){document.documentElement.classList.add("js-motion");}}catch(e){}`;

const gaMeasurementId = 'G-HL9MPBDDRB';
const gaSnippet = `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaMeasurementId}');`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="lp">
        <Script id="js-motion" strategy="beforeInteractive">
          {motionBootScript}
        </Script>
        <script
          async
          src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
        />
        <script dangerouslySetInnerHTML={{ __html: gaSnippet }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <LandingAnalytics />
        {children}
      </body>
    </html>
  );
}
