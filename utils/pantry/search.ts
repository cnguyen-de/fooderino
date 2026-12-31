import type { Item, ItemId } from '~~/types/pantry';
import { normName, tidy } from './ids';
import { isLive } from './merge';

const MATCHES = ['exact', 'word', 'prefix', 'word_prefix', 'substring', 'fuzzy'] as const;
export type MatchKind = (typeof MATCHES)[number];
export type MatchField = 'name' | 'alias' | 'tag';

export interface Hit {
  item_id: ItemId;
  via: MatchField;
  match: MatchKind;
  /** The name, alias or tag that matched, as written. */
  text: string;
}

/**
 * A text to match on, folded as `normName` does (and đ to d), with the accents kept beside it: `marks[i]`
 * holds those of `norm[i]`.
 */
interface Folded {
  norm: string;
  marks: string[];
  words: Word[];
}

interface Word {
  start: number;
  end: number;
  accented: boolean;
}

interface Entry extends Folded {
  via: MatchField;
  text: string;
}

/** Fuzzy matching below this length would match nearly every short word. */
const MIN_FUZZY_LENGTH = 4;
/** Shorter queries match inside a word only at its end: "öl" finds Olivenöl, but "ei" does not find Reis. */
const MIN_INFIX_LENGTH = 3;
const STROKE = '\u0335';

function fold(text: string): Folded {
  const decomposed = tidy(text.normalize('NFKD').toLowerCase()).replace(/đ/g, `d${STROKE}`);
  let norm = '';
  const marks: string[] = [];
  for (const [, base, accents] of decomposed.matchAll(/(\P{M})(\p{M}*)/gu)) {
    norm += base!;
    for (let i = 0; i < base!.length; i++) marks.push(accents!);
  }
  const words = [...norm.matchAll(/[\p{L}\p{N}]+/gu)].map(({ 0: word, index: start }) => {
    const end = start + word.length;
    return { start, end, accented: marks.slice(start, end).some(Boolean) };
  });
  return { norm, marks, words };
}

const startsWord = (text: Folded, at: number) => text.words.some((w) => w.start === at);
const endsWord = (text: Folded, at: number) => text.words.some((w) => w.end === at);

/**
 * Whether the accents typed in `q` fit `text` at `at`. Accents left out always fit, so "bo" and "bô" find "bột"
 * while it is being typed, but "bò" does not. A whole word written without accents fits any: "sữa" finds "sua".
 */
function accentsFit(text: Folded, q: Folded, at: number): boolean {
  return q.words.every((word) => {
    if (!word.accented) return true;
    const same = text.words.find((w) => w.start === at + word.start && w.end === at + word.end);
    if (same && !same.accented) return true;
    for (let i = word.start; i < word.end; i++)
      if ([...q.marks[i]!].some((mark) => !text.marks[at + i]!.includes(mark))) return false;
    return true;
  });
}

/** Whether two texts with the same letters are the same name: "dưa" is not "dứa", but "dua" can be either. */
function sameAccents(text: Folded, q: Folded): boolean {
  return q.words.every((word, n) => {
    if (!word.accented || !text.words[n]!.accented) return true;
    for (let i = word.start; i < word.end; i++) if (q.marks[i] !== text.marks[i]) return false;
    return true;
  });
}

function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** The letters of a range, with their accents when `accented`. One accented letter is one character. */
function letters(text: Folded, start: number, end: number, accented: boolean): string {
  if (!accented) return text.norm.slice(start, end);
  return [...text.norm.slice(start, end)].map((c, i) => c + text.marks[start + i]!).join('').normalize('NFC');
}

function isFuzzy(text: Folded, q: Folded): boolean {
  if (q.norm.length < MIN_FUZZY_LENGTH) return false;
  const limit = q.norm.length >= 6 ? 2 : 1;
  const typed = q.words.some((w) => w.accented);
  const whole = { start: 0, end: text.norm.length, accented: text.words.some((w) => w.accented) };
  return [whole, ...text.words].some(({ start, end, accented }) => {
    const both = typed && accented;
    return editDistance(letters(q, 0, q.norm.length, both), letters(text, start, end, both), limit) <= limit;
  });
}

/** The best way `text` contains `q`, not counting typos. */
function containedAs(text: Folded, q: Folded): Exclude<MatchKind, 'fuzzy'> | null {
  const length = q.norm.length;
  if (text.norm === q.norm && accentsFit(text, q, 0) && sameAccents(text, q)) return 'exact';
  let best: Exclude<MatchKind, 'fuzzy'> | null = null;
  for (let at = text.norm.indexOf(q.norm); at >= 0; at = text.norm.indexOf(q.norm, at + 1)) {
    if (!accentsFit(text, q, at)) continue;
    const starts = startsWord(text, at);
    const ends = endsWord(text, at + length);
    if (!starts && at > 0 && !ends && length < MIN_INFIX_LENGTH) continue;
    const match = starts && ends ? 'word' : at === 0 ? 'prefix' : starts ? 'word_prefix' : 'substring';
    if (!best || MATCHES.indexOf(match) < MATCHES.indexOf(best)) best = match;
  }
  return best;
}

function matchOf(text: Folded, q: Folded): MatchKind | null {
  return containedAs(text, q) ?? (isFuzzy(text, q) ? 'fuzzy' : null);
}

/** Whether `text` contains `query`, ignoring case and any accents the query leaves out. */
export function containsText(text: string, query: string): boolean {
  const q = fold(query);
  return !q.norm || containedAs(fold(text), q) !== null;
}

/** Match quality ranks first; at equal quality a name or alias outranks a tag. Picks an item's best entry. */
function score(via: MatchField, match: MatchKind): number {
  return MATCHES.indexOf(match) * 2 + (via === 'tag' ? 1 : 0);
}

/** Which items a search lists first: those at home, or those that ran out. */
export type SearchFirst = 'home' | 'out';

/** Stock ranks above match quality, but a typo guess never outranks an item that really contains the query. */
function tier(item: Item, match: MatchKind, first: SearchFirst): number {
  return (match === 'fuzzy' ? 2 : 0) + (item.amount > 0 === (first === 'home') ? 0 : 1);
}

export function buildSearchIndex(items: readonly Item[]): (query: string, first?: SearchFirst) => Hit[] {
  const indexed = items.filter(isLive).map((item) => {
    const entry = (via: MatchField, text: string): Entry => ({ via, text, ...fold(text) });
    return {
      item,
      sortKey: normName(item.name),
      entries: [
        entry('name', item.name),
        ...item.aliases.map((a) => entry('alias', a)),
        ...item.tags.map((t) => entry('tag', t.name))
      ]
    };
  });

  return (query, first = 'home') => {
    const q = fold(query);
    if (!q.norm) return [];
    const hits: { hit: Hit; tier: number; score: number; sortKey: string }[] = [];
    for (const { item, sortKey, entries } of indexed) {
      let best: { hit: Hit; score: number } | null = null;
      for (const e of entries) {
        const match = matchOf(e, q);
        if (!match) continue;
        const s = score(e.via, match);
        if (!best || s < best.score) best = { hit: { item_id: item.id, via: e.via, match, text: e.text }, score: s };
      }
      if (best) hits.push({ ...best, tier: tier(item, best.hit.match, first), sortKey });
    }
    return hits
      .sort((a, b) => a.tier - b.tier || a.score - b.score || a.sortKey.localeCompare(b.sortKey))
      .map((h) => h.hit);
  };
}
