import { describe, expect, it } from 'vitest';
import { buildSearchIndex, containsText } from '~~/utils/pantry';
import type { HouseholdId, Instant, Item, ItemId, Tag } from '~~/utils/pantry';

function item(id: string, name: string, over: { aliases?: string[]; tags?: Tag[] } & Partial<Item> = {}): Item {
  return {
    id: id as ItemId,
    household_id: 'h1' as HouseholdId,
    name,
    aliases: [],
    tags: [],
    unit: 'count',
    default_amount: 1,
    shelf_life_days: null, season: null, recurrence: null, staple: false,
    amount: 1,
    to_buy: 0,
    best_before: null,
    merged_into: null,
    deleted_at: null,
    ...over
  };
}

const items = [
  item('milk', 'Milk', { aliases: ['Melk'], tags: [{ kind: 'place', name: 'Fridge' }] }),
  item('oat', 'Oat milk', { aliases: ['Oatly'], amount: 0 }),
  item('creme', 'Crème fraîche', { tags: [{ kind: 'other', name: 'Dairy' }] }),
  item('salmon', 'Salmon', { tags: [{ kind: 'other', name: 'Fish' }] }),
  item('soap', 'Dish soap', { tags: [{ kind: 'store', name: 'Lidl' }] }),
  item('chicken', 'Chicken thighs'),
  item('gone', 'Milk powder', { deleted_at: '2026-11-01T00:00:00.000Z' as Instant }),
  item('merged', 'Semi skimmed milk', { merged_into: 'milk' as ItemId })
];
const search = buildSearchIndex(items);
const ids = (q: string) => search(q).map((h) => h.item_id);

describe('buildSearchIndex', () => {
  it('finds the same item by German, English and Vietnamese names, with or without accents', () => {
    const index = buildSearchIndex([item('milk', 'Milk', { aliases: ['Milch', 'Sữa'] })]);
    for (const query of ['milk', 'Milch', 'Sữa', 'sua']) {
      expect(index(query)).toHaveLength(1);
      expect(index(query)[0]).toMatchObject({ item_id: 'milk', match: 'exact' });
    }
  });

  it('finds items by alias', () => {
    expect(search('oatly')).toEqual([{ item_id: 'oat', via: 'alias', match: 'exact', text: 'Oatly' }]);
    expect(search('melk')[0]).toMatchObject({ item_id: 'milk', via: 'alias', match: 'exact' });
  });

  it('finds items by any kind of tag', () => {
    expect(ids('fridge')).toEqual(['milk']);
    expect(ids('dairy')).toEqual(['creme']);
    expect(ids('lidl')).toEqual(['soap']);
  });

  it('ranks exact, then whole word, then prefix, then word prefix, then substring', () => {
    expect(search('milk').map((h) => [h.item_id, h.match])).toEqual([
      ['milk', 'exact'],
      ['oat', 'word']
    ]);
    expect(search('ilk').map((h) => [h.item_id, h.match])).toEqual([
      ['milk', 'substring'],
      ['oat', 'substring']
    ]);
    expect(search('chick')[0]).toMatchObject({ item_id: 'chicken', match: 'prefix' });
  });

  it('tolerates one typo, and two in longer terms', () => {
    expect(ids('mlik')).toEqual([]);
    expect(search('milc').map((h) => [h.item_id, h.match])).toEqual([
      ['milk', 'fuzzy'],
      ['oat', 'fuzzy']
    ]);
    expect(ids('chikcen')).toEqual(['chicken']);
    expect(ids('mi')).toEqual(['milk', 'oat']);
  });

  it('folds case and diacritics both ways', () => {
    expect(search('creme fraiche')).toMatchObject([{ item_id: 'creme', match: 'exact' }]);
    expect(search('CRÈME')).toMatchObject([{ item_id: 'creme', match: 'word' }]);
  });

  it('ranks a name or alias above a tag at the same match quality, but an exact tag above a typo', () => {
    const index = buildSearchIndex([
      item('rice', 'Basmati', { tags: [{ kind: 'other', name: 'Rice' }] }),
      item('vinegar', 'Rice', {})
    ]);
    expect(index('rice').map((h) => [h.item_id, h.via])).toEqual([
      ['vinegar', 'name'],
      ['rice', 'tag']
    ]);
    expect(ids('fish')).toEqual(['salmon', 'soap']);
  });

  it('ranks items at home above items that ran out, even on a closer match', () => {
    const index = buildSearchIndex([
      item('milk', 'Milk', { amount: 0 }),
      item('powder', 'Milk powder', { amount: 0 }),
      item('oat', 'Oat milk', { amount: 0.5 }),
      item('almond', 'Almond milk')
    ]);
    expect(index('milk').map((h) => h.item_id)).toEqual(['almond', 'oat', 'milk', 'powder']);
    expect(index('milk', 'out').map((h) => h.item_id)).toEqual(['milk', 'powder', 'almond', 'oat']);
  });

  it('ranks a real match that ran out above a typo guess at home', () => {
    const index = buildSearchIndex([item('silk', 'Silk'), item('milk', 'Milk', { amount: 0 })]);
    expect(index('milk').map((h) => h.item_id)).toEqual(['milk', 'silk']);

    const reversed = buildSearchIndex([item('silk', 'Silk', { amount: 0 }), item('milk', 'Milk')]);
    expect(reversed('milk', 'out').map((h) => h.item_id)).toEqual(['milk', 'silk']);
  });

  it('includes items at zero stock and skips deleted or merged items', () => {
    expect(ids('oat')).toEqual(['oat']);
    expect(ids('powder')).toEqual([]);
    expect(ids('skimmed')).toEqual([]);
  });

  describe('with accents', () => {
    const find = (names: string[], q: string) => buildSearchIndex(names.map((n) => item(n, n)))(q);
    const names = (all: string[], q: string) => find(all, q).map((h) => h.item_id);

    it('drops names whose accents differ from the ones typed', () => {
      const all = ['Bò', 'Bột', 'Bơ', 'Thịt bò', 'Bohnen'];
      expect(names(all, 'bò')).toEqual(['Bò', 'Thịt bò']);
      expect(names(all, 'bơ')).toEqual(['Bơ']);
      expect(names(all, 'bột')).toEqual(['Bột']);
      expect(names(['Bò'], 'bot')).toEqual([]);
    });

    it('finds every reading of a query without accents, whole words first', () => {
      expect(names(['Bột', 'Thịt bò', 'Bò'], 'bo')).toEqual(['Bò', 'Thịt bò', 'Bột']);
    });

    it('keeps finding a name while its accents are being typed', () => {
      for (const q of ['b', 'bo', 'bô', 'bôt', 'bột']) expect(names(['Bột'], q)).toEqual(['Bột']);
    });

    it('takes only the same accents, or none on either side, as the exact name', () => {
      const exact = (all: string[], q: string) =>
        find(all, q).filter((h) => h.match === 'exact').map((h) => h.item_id);
      expect(exact(['Dưa', 'Dứa', 'Dừa'], 'dưa')).toEqual(['Dưa']);
      expect(exact(['Dưa', 'Dứa', 'Dừa'], 'dua')).toHaveLength(3);
      expect(exact(['Sua'], 'sữa')).toEqual(['Sua']);
    });

    it('treats đ as d with an accent', () => {
      expect(names(['Đậu hũ', 'Dầu ăn'], 'dau')).toEqual(['Dầu ăn', 'Đậu hũ']);
      expect(names(['Đậu hũ', 'Dầu ăn'], 'đậu')).toEqual(['Đậu hũ']);
    });

    it('still forgives a wrong accent in a longer word', () => {
      expect(find(['Bánh'], 'bành')).toMatchObject([{ match: 'fuzzy' }]);
    });
  });

  it('matches short queries inside a word only at its end', () => {
    const index = buildSearchIndex([item('rice', 'Reis'), item('egg', 'Ei'), item('oil', 'Olivenöl')]);
    expect(index('ei').map((h) => h.item_id)).toEqual(['egg']);
    expect(index('öl').map((h) => h.item_id)).toEqual(['oil']);
  });

  it('checks a single text the same way', () => {
    expect(containsText('Bánh bột lọc', 'bò')).toBe(false);
    expect(containsText('Phở bò', 'bò')).toBe(true);
    expect(containsText('Phở bò', 'pho')).toBe(true);
    expect(containsText('Phở bò', ' ')).toBe(true);
  });

  it('returns nothing for a blank query', () => {
    expect(search('   ')).toEqual([]);
  });
});
