// Calendar days as 'YYYY-MM-DD' and months as 'YYYY-MM', in the device's time zone (the
// zone lib/api.ts sends). Never use `new Date('YYYY-MM-DD')`: it means midnight UTC, which
// is the day before in the Americas.

const pad = (n: number) => String(n).padStart(2, '0');

/** '2026-12' */
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** '2026-12-01' */
export const dateKey = (d: Date) => `${monthKey(d)}-${pad(d.getDate())}`;

/** '2026-12-01' → that day at local midnight, or null if it isn't a real date. */
export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dateKey(d) === key ? d : null; // Feb 30 would roll over to March
}

/** The first of the month `delta` months away. */
export const addMonths = (d: Date, delta: number) => new Date(d.getFullYear(), d.getMonth() + delta, 1);

/** A month as rows of 7 days, Sunday first; null where a cell belongs to another month. */
export function monthWeeks(month: Date): (Date | null)[][] {
  const year = month.getFullYear();
  const m = month.getMonth();
  const blanks = new Date(year, m, 1).getDay();
  const days = new Date(year, m + 1, 0).getDate();
  return Array.from({ length: Math.ceil((blanks + days) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - blanks + 1;
      return day >= 1 && day <= days ? new Date(year, m, day) : null;
    }),
  );
}
