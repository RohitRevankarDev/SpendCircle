import { describe, it, expect } from 'vitest';
import { scoreMatch, findBestMatch, type Observation, type Candidate } from '../src/index.ts';

const T = Date.UTC(2026, 11, 12, 10, 0, 0);
const obs: Observation = { id: 'o1', direction: 'debit', amountPaise: 15000, observedAt: T, merchant: 'SWIGGY', reference: '123456789012', accountId: 'acc1' };
const cand = (o: Partial<Candidate> & { id: string }): Candidate => ({ direction: 'debit', amountPaise: 15000, occurredAt: T + 120_000, ...o });

describe('reconciliation', () => {
  it('auto-matches on a shared reference plus corroboration', () => {
    const r = findBestMatch(obs, [cand({ id: 't1', merchant: 'Swiggy', reference: '123456789012', accountId: 'acc1' })]);
    expect(r.decision).toBe('auto_match');
  });
  it('never matches on amount and time alone', () => {
    const r = findBestMatch({ ...obs, merchant: null, reference: null, accountId: null }, [cand({ id: 't1' })]);
    expect(r.decision).toBe('no_match');
  });
  it('hard-rejects direction, amount, reference and account conflicts and stale times', () => {
    expect(scoreMatch(obs, cand({ id: 't', direction: 'credit' })).score).toBe(0);
    expect(scoreMatch(obs, cand({ id: 't', amountPaise: 15001 })).score).toBe(0);
    expect(scoreMatch(obs, cand({ id: 't', merchant: 'Swiggy', reference: '999999999999' })).score).toBe(0);
    expect(scoreMatch(obs, cand({ id: 't', accountId: 'acc2', reference: '123456789012' })).score).toBe(0);
    expect(scoreMatch(obs, cand({ id: 't', occurredAt: T + 49 * 3_600_000 })).score).toBe(0);
  });
  it('sends plausible-but-unproven matches to review, never auto', () => {
    const o = { ...obs, reference: null };
    const r = findBestMatch(o, [cand({ id: 't1', merchant: 'Swiggy', accountId: 'acc1' })]);
    expect(r.decision).toBe('needs_review');
  });
  it('flags near-tied candidates as ambiguous and keeps them for review', () => {
    const o = { ...obs, reference: null };
    const r = findBestMatch(o, [cand({ id: 't1', merchant: 'Swiggy', accountId: 'acc1' }), cand({ id: 't2', merchant: 'Swiggy', accountId: 'acc1' })]);
    expect(r.decision).toBe('needs_review');
    expect(r.ambiguous).toBe(true);
    expect(r.alternatives.length).toBe(1);
  });
});
