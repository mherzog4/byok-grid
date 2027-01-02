'use client';

import { useEffect } from 'react';

export function LandingMotion() {
  useEffect(() => {
    const playTargets = document.querySelectorAll('[data-play-in-view]');
    if (!('IntersectionObserver' in window)) {
      playTargets.forEach((element) => {
        element.classList.add('is-in');
      });
    } else {
      const playObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-in');
              playObserver.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.35 }
      );
      playTargets.forEach((element) => {
        playObserver.observe(element);
      });
    }

    const root = document.documentElement;
    if (!root.classList.contains('js-motion')) {
      return;
    }

    const loads = document.querySelectorAll('[data-reveal-load]');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        loads.forEach((element) => {
          element.classList.add('in');
        });
      });
    });

    const targets: Element[] = [];
    document.querySelectorAll('[data-reveal]').forEach((element) => {
      targets.push(element);
    });
    document.querySelectorAll('[data-reveal-row]').forEach((row) => {
      Array.from(row.children).forEach((child, index) => {
        if (child instanceof HTMLElement) {
          child.style.setProperty('--reveal-delay', `${index * 80}ms`);
        }
        targets.push(child);
      });
    });

    const revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            revealObserver.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.12 }
    );
    targets.forEach((element) => {
      revealObserver.observe(element);
    });

    const onHashChange = () => {
      targets.forEach((element) => {
        if (element.getBoundingClientRect().top < window.innerHeight) {
          element.classList.add('in');
        }
      });
    };
    window.addEventListener('hashchange', onHashChange);

    return () => {
      window.removeEventListener('hashchange', onHashChange);
      revealObserver.disconnect();
    };
  }, []);

  return null;
}
