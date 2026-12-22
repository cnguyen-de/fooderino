import type { LocalDate, PantryItem } from '~~/types/pantry';
import type { CalendarEntry, ImportWindow, Month, Season } from '~~/types/season';
import { normName } from '~~/utils/pantry/ids';

export function isMonth(v: unknown): v is Month {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12;
}

/** Exactly `{ from, to }`, both months: the shape the server's `season_valid` check accepts. */
export function isSeason(v: unknown): v is Season {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  const o = v as Record<string, unknown>;
  return keys.length === 2 && isMonth(o.from) && isMonth(o.to);
}

export function monthOf(date: LocalDate): Month {
  return Number(date.slice(5, 7)) as Month;
}

export function inSeason(season: Season, month: Month): boolean {
  return season.from <= season.to
    ? month >= season.from && month <= season.to
    : month >= season.from || month <= season.to;
}

/** Whether the item's own season includes the month of `date`. */
export function inSeasonOn(item: { season: Season | null }, date: LocalDate): boolean {
  return item.season !== null && inSeason(item.season, monthOf(date));
}

/** 0 while in season, else the months until it starts. */
export function monthsUntil(season: Season, month: Month): number {
  return inSeason(season, month) ? 0 : (season.from - month + 12) % 12;
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const;

export function monthName(month: Month, style: 'short' | 'long' = 'short'): string {
  return (style === 'short' ? SHORT : LONG)[month - 1]!;
}

/** "Jun–Sep", "Nov–Feb", or "Jul" for a single month. */
export function formatSeason(season: Season): string {
  const from = monthName(season.from);
  return season.from === season.to ? from : `${from}–${monthName(season.to)}`;
}

const indexes = new WeakMap<readonly CalendarEntry[], Map<string, CalendarEntry>>();

function indexOf(calendar: readonly CalendarEntry[]): Map<string, CalendarEntry> {
  let index = indexes.get(calendar);
  if (!index) {
    index = new Map();
    for (const entry of calendar) {
      for (const name of [entry.name, ...entry.aliases]) {
        const key = normName(name);
        if (!index.has(key)) index.set(key, entry);
      }
    }
    indexes.set(calendar, index);
  }
  return index;
}

/** The entry any of `names` stands for, ignoring case and accents. */
export function matchCalendar(calendar: readonly CalendarEntry[], names: readonly string[]): CalendarEntry | undefined {
  const index = indexOf(calendar);
  for (const name of names) {
    const entry = index.get(normName(name));
    if (entry) return entry;
  }
  return undefined;
}

/** "From Spain, Italy", or "Imported" when the sources name no country. */
export function importText({ origin }: ImportWindow): string {
  return origin ? `From ${origin}` : 'Imported';
}

/** The import months the calendar knows for an item, by its name or an alias. */
export function importsOf(calendar: readonly CalendarEntry[], item: Pick<PantryItem, 'name' | 'aliases'>) {
  return matchCalendar(calendar, [item.name, ...item.aliases])?.imports ?? [];
}

/**
 * The items with a season of their own, by group. Shops import from everywhere, so an item out of season can
 * still be good: the calendar's import months count too, below the season itself. Within a group: what ends this
 * month, then what is in stock, then by how soon it starts, then by name.
 */
export function seasonalItems(
  items: readonly PantryItem[],
  month: Month,
  calendar: readonly CalendarEntry[] = []
): SeasonalItem[] {
  const first = (yes: boolean) => (yes ? 0 : 1);
  const next = ((month % 12) + 1) as Month;
  return items
    .flatMap((item): SeasonalItem[] => {
      const { season } = item;
      if (!season) return [];
      const imports = importsOf(calendar, item);
      const untilSeason = monthsUntil(season, month);
      const soonest = [...imports].sort((a, b) => monthsUntil(a, month) - monthsUntil(b, month))[0];
      const imported = soonest && monthsUntil(soonest, month) < untilSeason ? soonest : undefined;
      const until = imported ? monthsUntil(imported, month) : untilSeason;
      const group: SeasonGroup =
        untilSeason === 0 ? 'now' : until === 0 ? 'import' : until <= SOON_MONTHS ? 'soon' : 'off';
      const endsThisMonth =
        group === 'now'
          ? season.to === month
          : group === 'import' && ![season, ...imports].some((window) => inSeason(window, next));
      return [{ item, season, imported, until, group, endsThisMonth }];
    })
    .sort(
      (a, b) =>
        GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
        first(a.endsThisMonth) - first(b.endsThisMonth) ||
        first(a.item.amount > 0) - first(b.item.amount > 0) ||
        a.until - b.until ||
        a.item.name.localeCompare(b.item.name)
    );
}

/** In season now, out of season but well imported, starting within `SOON_MONTHS`, or further out. */
export type SeasonGroup = 'now' | 'import' | 'soon' | 'off';
export const SOON_MONTHS = 2;
const GROUP_ORDER: Record<SeasonGroup, number> = { now: 0, import: 1, soon: 2, off: 3 };

export interface SeasonalItem {
  item: PantryItem;
  season: Season;
  /** The import months that are on now, or that start before the season does. */
  imported?: ImportWindow;
  /** Months until the season or those imports start; 0 while either is on. */
  until: number;
  group: SeasonGroup;
  endsThisMonth: boolean;
}
