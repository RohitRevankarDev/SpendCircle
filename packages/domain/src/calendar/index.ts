/** Calendar dates are plain 'YYYY-MM-DD' strings in the user's local timezone. */
export type IsoDate = string;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(v: string): boolean {
  const m = ISO.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

function toUtcMs(v: IsoDate): number {
  if (!isIsoDate(v)) throw new RangeError(`Invalid ISO date: ${v}`);
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / 86_400_000);
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return fromUtcMs(toUtcMs(d) + n * 86_400_000);
}

/** The local calendar date of an instant in an IANA timezone (default Asia/Kolkata). */
export function isoDateInZone(epochMs: number, timeZone = 'Asia/Kolkata'): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(epochMs));
}

export interface Period {
  start: IsoDate;
  end: IsoDate; // inclusive
}

/**
 * Monthly budget period containing `date`. startDay (1-28) supports salary-cycle
 * months, e.g. startDay 25 -> 25th to 24th. Capped at 28 so every month has the day.
 */
export function monthPeriod(date: IsoDate, startDay = 1): Period {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 28) {
    throw new RangeError('startDay must be an integer between 1 and 28');
  }
  toUtcMs(date);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  let sy = y;
  let sm = m;
  if (d < startDay) {
    sm -= 1;
    if (sm === 0) {
      sm = 12;
      sy -= 1;
    }
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const start = `${sy}-${pad(sm)}-${pad(startDay)}`;
  const ny = sm === 12 ? sy + 1 : sy;
  const nm = sm === 12 ? 1 : sm + 1;
  const nextStart = `${ny}-${pad(nm)}-${pad(startDay)}`;
  return { start, end: addDays(nextStart, -1) };
}

/** ISO week (Monday to Sunday) containing `date`. */
export function weekPeriod(date: IsoDate): Period {
  const dow = new Date(toUtcMs(date)).getUTCDay(); // 0 = Sunday
  const start = addDays(date, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}
