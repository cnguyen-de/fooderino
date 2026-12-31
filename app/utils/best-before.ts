import type { LocalDate, Recurrence } from '~~/types/pantry';
import { DEFAULT_RULES, daysBetween, daysLeftText, formatRecurrence, isLocalDate, nextOccurrence } from '~~/utils/pantry';

const shortDate = (date: LocalDate) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** A best-before as the item sheet and the unpack list show it: "In 3 days · 25 Dec". Empty without a date. */
export function bestBeforeText(date: string, today: LocalDate): string {
  if (!isLocalDate(date)) return '';
  return `${daysLeftText(daysBetween(today, date))} · ${shortDate(date)}`;
}

/** Whether Home lists stock with this date under "Use soon". */
export const isUseSoon = (date: string, today: LocalDate) =>
  isLocalDate(date) && daysBetween(today, date) <= DEFAULT_RULES.useSoonDays;

/** The next date after today that a recurring item is replaced on. */
export const nextDate = (r: Recurrence, today: LocalDate): LocalDate =>
  r.start > today ? r.start : nextOccurrence(r, today);

/** A recurring date as the item sheet shows it: "1 Feb · every month". Empty without one. */
export function recurrenceText(r: Recurrence | null, today: LocalDate): string {
  return r ? `${shortDate(nextDate(r, today))} · ${formatRecurrence(r)}` : '';
}
