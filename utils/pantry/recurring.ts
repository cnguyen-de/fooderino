import type {
  BagEntry,
  CommandId,
  EventId,
  Item,
  ItemEvent,
  ItemId,
  LocalDate,
  Recurrence,
  RecurrenceUnit
} from '~~/types/pantry';
import { addDays, daysBetween, isLocalDate, localDateOf } from './dates';

const UNITS: readonly RecurrenceUnit[] = ['day', 'week', 'month'];
const DAYS_IN: Record<RecurrenceUnit, number> = { day: 1, week: 7, month: 30 };
const MAX_EVERY = 365;
/** A recurring item is suggested at most this many days before its date. */
const MAX_LEAD_DAYS = 7;

/** Exactly `{ start, every, unit }`: the shape the server's `recurrence_valid` check accepts. */
export function isRecurrence(v: unknown): v is Recurrence {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    Object.keys(v).length === 3 &&
    isLocalDate(o.start) &&
    Number.isInteger(o.every) &&
    (o.every as number) >= 1 &&
    (o.every as number) <= MAX_EVERY &&
    UNITS.includes(o.unit as RecurrenceUnit)
  );
}

/** A month later is the same day, or the month's last day when it has no such day: 31 Jan, 28 Feb, 31 Mar. */
function addMonths(date: LocalDate, months: number): LocalDate {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10) as LocalDate;
}

/** Counted from `start` each time, so a short month never moves the dates after it. */
function occurrence({ start, every, unit }: Recurrence, n: number): LocalDate {
  return unit === 'month' ? addMonths(start, n * every) : addDays(start, n * every * DAYS_IN[unit]);
}

/** The index of the last date on or before `day`, or -1 when `day` is before `start`. */
function lastIndex(r: Recurrence, day: LocalDate): number {
  if (day < r.start) return -1;
  if (r.unit !== 'month') return Math.floor(daysBetween(r.start, day) / (r.every * DAYS_IN[r.unit]));
  const months = (d: LocalDate) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const n = Math.floor((months(day) - months(r.start)) / r.every);
  return occurrence(r, n) <= day ? n : n - 1;
}

/** The first date after `day`. */
export function nextOccurrence(r: Recurrence, day: LocalDate): LocalDate {
  return occurrence(r, lastIndex(r, day) + 1);
}

/** How long before its date an item is suggested: up to a week, less for one that comes round often. */
export function leadDays({ every, unit }: Recurrence): number {
  return Math.min(MAX_LEAD_DAYS, Math.floor((every * DAYS_IN[unit]) / 3));
}

const RUN_STEPS = { list: 0, bin: 1 } as const;

/**
 * The id of the command that handles one date of one item. Every phone derives the same id, so when several
 * open the app on that day the server applies the first and answers the rest with its receipt.
 */
export function runId(item: ItemId, date: LocalDate, step: keyof typeof RUN_STEPS): CommandId {
  const mark = Number(date.replaceAll('-', '')) * 2 + RUN_STEPS[step];
  const head = (parseInt(item.slice(0, 8), 16) ^ mark) >>> 0;
  return (head.toString(16).padStart(8, '0') + item.slice(8)) as string as CommandId;
}

type Log = ReadonlyMap<CommandId, unknown>;
type Recurring = Pick<Item, 'id' | 'recurrence'>;

/** The latest date that has come and that no phone has handled yet. Dates missed before it are skipped. */
export function dueDate({ id, recurrence }: Recurring, today: LocalDate, log: Log): LocalDate | null {
  if (!recurrence) return null;
  const n = lastIndex(recurrence, today);
  if (n < 0) return null;
  const date = occurrence(recurrence, n);
  return log.has(runId(id, date, 'list')) ? null : date;
}

/** The date an item waits for: one that has come but is not handled yet, else the next one. */
export function upcomingDate(item: Recurring, today: LocalDate, log: Log): LocalDate | null {
  return item.recurrence && (dueDate(item, today, log) ?? nextOccurrence(item.recurrence, today));
}

/**
 * What arrived for an item since it was first suggested for `date`: bought and unpacked, or added at home by
 * hand. That is the replacement, so it is neither thrown out with the old stock nor bought again.
 */
export function replacement(
  { recurrence }: { recurrence: Recurrence },
  date: LocalDate,
  events: readonly ItemEvent[],
  openBag: readonly BagEntry[]
): { home: number; bagged: boolean } {
  const since = addDays(date, -leadDays(recurrence));
  const reversed = new Set<EventId>();
  for (const e of events) if (e.kind === 'correction' && e.reverses) reversed.add(e.reverses);
  let home = 0;
  for (const e of events) {
    if (reversed.has(e.id) || localDateOf(e.occurred_at) < since) continue;
    if (e.kind === 'purchase') home += e.qty;
    if (e.kind === 'correction' && !e.reverses) home += Math.max(0, e.after.amount - e.before.amount);
  }
  for (const b of openBag) if (localDateOf(b.bought_at) >= since) home -= b.qty;
  return { home: Math.max(0, home), bagged: openBag.length > 0 };
}

/** "every month", "every 2 weeks". */
export function formatRecurrence({ every, unit }: Recurrence): string {
  return every === 1 ? `every ${unit}` : `every ${every} ${unit}s`;
}
