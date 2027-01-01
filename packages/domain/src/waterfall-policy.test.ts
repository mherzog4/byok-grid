import { describe, expect, it } from 'vitest';
import {
  decideWaterfallAfterProvider,
  rankWaterfallProviders,
} from './waterfall-policy';

describe('waterfall product policy', () => {
  it.each([
    ['match', 'stop_success'],
    ['no_match', 'continue'],
    ['rate_limited', 'retry_current'],
    ['invalid_input', 'stop_failure'],
    ['provider_error', 'stop_failure'],
  ] as const)('maps %s to %s', (outcome, expected) => {
    expect(decideWaterfallAfterProvider(outcome)).toBe(expected);
  });
});

describe('rankWaterfallProviders', () => {
  const stats = (providerId: string, attempts: number, matches: number) => ({
    attempts,
    errors: 0,
    matches,
    name: providerId,
    noMatches: attempts - matches,
    providerId,
  });

  it('puts the provider with the best hit rate first', () => {
    expect(
      rankWaterfallProviders([stats('a', 100, 10), stats('b', 100, 60)])
    ).toEqual(['b', 'a']);
  });

  it('keeps under-sampled providers in their configured slot', () => {
    expect(
      rankWaterfallProviders([
        stats('a', 100, 10),
        stats('new', 3, 3),
        stats('c', 100, 50),
      ])
    ).toEqual(['c', 'new', 'a']);
  });

  it('divides hit rate by request cost', () => {
    expect(
      rankWaterfallProviders(
        [stats('cheap', 100, 40), stats('pricey', 100, 60)],
        new Map([['pricey', 3]])
      )
    ).toEqual(['cheap', 'pricey']);
  });
});
