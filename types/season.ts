export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** Inclusive months. A season with `from > to` runs past December, such as November to February. */
export interface Season {
  from: Month;
  to: Month;
}

export type ProduceKind = 'vegetable' | 'fruit';

/** Months outside the season when shops still have plenty of it from elsewhere, such as Spanish strawberries in April. */
export interface ImportWindow extends Season {
  /** Where it comes from, to follow "From". Absent when the sources name no country. */
  origin?: string;
}

/** One line of the German season calendar shipped with the app. */
export interface CalendarEntry {
  /** As German shops label it. */
  name: string;
  /** Other names the household may use (English, Vietnamese, spellings). Matched with `normName` against item names and aliases. */
  aliases: readonly string[];
  kind: ProduceKind;
  season: Season;
  /** Never overlaps `season`. */
  imports?: readonly ImportWindow[];
}
