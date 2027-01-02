'use client';

import { useEffect } from 'react';

const githubCtaHref = 'https://github.com/mherzog4/byok-table';
const githubCtaLabel = 'Clone on GitHub';

type GtagFn = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: GtagFn;
  }
}

function send(name: string, params: Record<string, string>): void {
  if (typeof window.gtag === 'function') {
    window.gtag('event', name, params);
  }
}

function placeFor(node: Element): string {
  if (node.closest('#nav')) return 'nav';
  const section = node.closest('section[id]');
  return section?.id ? section.id : 'unknown';
}

function quickStartPlace(place: string): string {
  if (place === 'hero') return 'hero_quick_start';
  if (place === 'final-cta') return 'final_cta_quick_start';
  return `${place.replaceAll('-', '_')}_quick_start`;
}

function sectionIdFor(node: Element): string {
  if (node.id) return node.id;
  return node.tagName === 'FOOTER' ? 'footer' : '';
}

export function LandingAnalytics() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a');
      if (!link) return;

      const href = link.getAttribute('href');
      const label = (link.textContent ?? '').replace(/\s+/gu, ' ').trim();

      if (href === githubCtaHref && label === githubCtaLabel) {
        const place = placeFor(link);
        send('cta_click', { place, page_section: place });
        return;
      }

      if (href === '#quick-start' && link.classList.contains('btn')) {
        const place = quickStartPlace(placeFor(link));
        send('cta_click', { place, page_section: place });
      }
    };

    document.addEventListener('click', onClick);

    const seen = new Set<string>();
    const sections: Element[] = [...document.querySelectorAll('section[id]')];
    const footer = document.querySelector('footer[id], footer');
    if (footer) sections.push(footer);

    const markSeen = (section: Element) => {
      const sectionId = sectionIdFor(section);
      if (!sectionId || seen.has(sectionId)) return;
      seen.add(sectionId);
      send('section_view', { section_id: sectionId });
    };

    if (!('IntersectionObserver' in window)) {
      sections.forEach(markSeen);
      return () => {
        document.removeEventListener('click', onClick);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          markSeen(entry.target);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0 }
    );
    sections.forEach((section) => {
      observer.observe(section);
    });

    return () => {
      document.removeEventListener('click', onClick);
      observer.disconnect();
    };
  }, []);

  return null;
}
