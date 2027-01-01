export type ProviderOutcome =
  'match' | 'no_match' | 'invalid_input' | 'rate_limited' | 'provider_error';

export type WaterfallDecision =
  'continue' | 'retry_current' | 'stop_failure' | 'stop_success';

/**
 * Product policy seam for multi-provider columns.
 *
 * TODO(product owner): revise this mapping if a no-match, rate limit, or
 * provider error should consume a different fallback or failure policy.
 */
export function decideWaterfallAfterProvider(
  outcome: ProviderOutcome
): WaterfallDecision {
  switch (outcome) {
    case 'match':
      return 'stop_success';
    case 'no_match':
      return 'continue';
    case 'rate_limited':
      return 'retry_current';
    case 'invalid_input':
    case 'provider_error':
      return 'stop_failure';
  }
}

export interface WaterfallProviderStats {
  attempts: number;
  errors: number;
  matches: number;
  name: string;
  noMatches: number;
  providerId: string;
}

/** Providers with fewer attempts than this keep their configured position. */
export const MINIMUM_WATERFALL_SAMPLE = 20;

/**
 * Orders providers by expected hits per request (hit rate / cost). For a
 * sequential "stop at first match" search, this order minimizes the expected
 * number of paid requests for each row.
 *
 * Providers with too little data keep their slot, so one lucky run cannot
 * move an untested provider to the front.
 */
export function rankWaterfallProviders(
  providers: readonly WaterfallProviderStats[],
  costPerRequest: ReadonlyMap<string, number> = new Map()
): string[] {
  // ponytail: cost defaults to 1 request; pass real prices when connectors report them.
  const score = (provider: WaterfallProviderStats) =>
    provider.matches /
    provider.attempts /
    Math.max(costPerRequest.get(provider.providerId) ?? 1, Number.EPSILON);
  const measured = providers
    .filter((provider) => provider.attempts >= MINIMUM_WATERFALL_SAMPLE)
    .sort((left, right) => score(right) - score(left));
  let next = 0;
  return providers.map((provider) =>
    provider.attempts >= MINIMUM_WATERFALL_SAMPLE
      ? measured[next++]!.providerId
      : provider.providerId
  );
}
