import type { Paise } from '../money/index.ts';

export interface Observation {
  id: string;
  direction: 'debit' | 'credit';
  amountPaise: Paise;
  observedAt: number; // epoch ms
  merchant?: string | null;
  reference?: string | null;
  accountId?: string | null;
}

export interface Candidate {
  id: string;
  direction: 'debit' | 'credit';
  amountPaise: Paise;
  occurredAt: number; // epoch ms
  merchant?: string | null;
  reference?: string | null;
  accountId?: string | null;
}

export type MatchDecision = 'auto_match' | 'needs_review' | 'no_match';

export interface MatchScore {
  candidateId: string;
  score: number;
  signals: string[];
}

export const AUTO_MATCH_MIN = 80;
export const REVIEW_MIN = 40;
const MIN = 60_000;
const HOUR = 60 * MIN;

const STOP = new Set(['pvt', 'ltd', 'limited', 'upi', 'vpa', 'india', 'payments', 'private', 'the']);

export function normalizeMerchant(raw: string | null | undefined): string {
  if (!raw) return '';
  const beforeAt = raw.split('@')[0] ?? '';
  return beforeAt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !STOP.has(t))
    .join(' ');
}

function merchantSimilarity(a: string, b: string): 'exact' | 'partial' | 'none' {
  if (!a || !b) return 'none';
  if (a === b) return 'exact';
  if (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a))) return 'partial';
  const tb = new Set(b.split(' ').filter((t) => t.length >= 4));
  return a.split(' ').some((t) => t.length >= 4 && tb.has(t)) ? 'partial' : 'none';
}

/**
 * Multi-signal match score. Amount + direction must agree (hard gate), but amount and time
 * alone can never reach even the review threshold. Auto-match needs a reference match, or
 * several independent signals.
 */
export function scoreMatch(obs: Observation, cand: Candidate): MatchScore {
  const zero = (why: string): MatchScore => ({ candidateId: cand.id, score: 0, signals: [why] });
  if (obs.direction !== cand.direction) return zero('direction_mismatch');
  if (obs.amountPaise !== cand.amountPaise) return zero('amount_mismatch');

  const gap = Math.abs(obs.observedAt - cand.occurredAt);
  if (gap > 48 * HOUR) return zero('too_far_apart_in_time');
  if (obs.accountId && cand.accountId && obs.accountId !== cand.accountId) return zero('account_conflict');

  const refA = obs.reference?.trim();
  const refB = cand.reference?.trim();
  if (refA && refB && refA !== refB) return zero('reference_conflict');

  let score = 0;
  const signals: string[] = [];
  if (refA && refB && refA === refB) {
    score += 70;
    signals.push('reference_match');
  }
  const sim = merchantSimilarity(normalizeMerchant(obs.merchant), normalizeMerchant(cand.merchant));
  if (sim === 'exact') {
    score += 20;
    signals.push('merchant_exact');
  } else if (sim === 'partial') {
    score += 10;
    signals.push('merchant_partial');
  }
  if (gap <= 5 * MIN) {
    score += 15;
    signals.push('time_within_5m');
  } else if (gap <= HOUR) {
    score += 8;
    signals.push('time_within_1h');
  } else if (gap <= 24 * HOUR) {
    score += 3;
    signals.push('time_within_24h');
  }
  if (obs.accountId && cand.accountId && obs.accountId === cand.accountId) {
    score += 10;
    signals.push('account_match');
  }
  return { candidateId: cand.id, score, signals };
}

export interface MatchResult {
  decision: MatchDecision;
  best: MatchScore | null;
  alternatives: MatchScore[];
  ambiguous: boolean;
}

/** Pick the best candidate; if two candidates are nearly tied, force human review. */
export function findBestMatch(obs: Observation, candidates: readonly Candidate[]): MatchResult {
  const scored = candidates
    .map((c) => scoreMatch(obs, c))
    .filter((s) => s.score >= REVIEW_MIN)
    .sort((a, b) => b.score - a.score || (a.candidateId < b.candidateId ? -1 : 1));
  const best = scored[0] ?? null;
  if (!best) return { decision: 'no_match', best: null, alternatives: [], ambiguous: false };
  const second = scored[1];
  const ambiguous = !!second && best.score - second.score < 10;
  const decision: MatchDecision = best.score >= AUTO_MATCH_MIN && !ambiguous ? 'auto_match' : 'needs_review';
  return { decision, best, alternatives: scored.slice(1), ambiguous };
}

/**
 * Canonical string for exact-replay protection of one notification. The API hashes it.
 * This is NOT used to merge different observations.
 */
export function observationFingerprint(o: Omit<Observation, 'id'> & { source: string }): string {
  const key = o.reference?.trim() || normalizeMerchant(o.merchant);
  return [o.source, o.direction, o.amountPaise, Math.floor(o.observedAt / 1000), key, o.accountId ?? ''].join('|');
}
