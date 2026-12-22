import type { LocalDate } from '~~/types/pantry';
import { DEFAULT_RULES, daysBetween, daysLeftText, isLocalDate } from '~~/utils/pantry';

/** A best-before as the item sheet and the unpack list show it: "In 3 days · 25 Dec". Empty without a date. */
export function bestBeforeText(date: string, today: LocalDate): string {
  if (!isLocalDate(date)) return '';
  const day = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${daysLeftText(daysBetween(today, date))} · ${day}`;
}

/** Whether Home lists stock with this date under "Use soon". */
export const isUseSoon = (date: string, today: LocalDate) =>
  isLocalDate(date) && daysBetween(today, date) <= DEFAULT_RULES.useSoonDays;
