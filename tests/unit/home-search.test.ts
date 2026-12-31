import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick, ref, shallowRef } from 'vue';
import type { HouseholdId, Item, ItemId } from '~~/types/pantry';
import { buildSearchIndex } from '~~/utils/pantry';
import Home from '../../app/components/tabs/HomeTab.vue';

const item = (name: string, amount: number): Item => ({
  id: name as ItemId,
  name,
  aliases: [],
  tags: [],
  unit: 'count',
  default_amount: 1,
  shelf_life_days: null,
  season: null,
  recurrence: null,
  staple: false,
  amount,
  to_buy: 0,
  best_before: null,
  household_id: 'h' as HouseholdId,
  merged_into: null,
  deleted_at: null
});

function renderPage(start: Item[]) {
  const items = shallowRef(start);
  vi.stubGlobal('usePantry', () => ({
    view: ref({
      home: { useSoon: [], mostUsed: [], byPlace: [] },
      byId: (id: ItemId) => items.value.find((i) => i.id === id),
      history: () => []
    }),
    search: (query: string) =>
      buildSearchIndex(items.value)(query).map((hit) => ({
        ...hit,
        item: items.value.find((i) => i.id === hit.item_id)!
      })),
    ops: {},
    ready: ref(true),
    historyComplete: ref(true)
  }));
  vi.stubGlobal('usePantryAction', () => vi.fn());
  const page = mount(Home, {
    props: { active: true },
    global: {
      stubs: {
        Button: true,
        Collapsible: true,
        CollapsibleContent: true,
        CollapsibleTrigger: true,
        ItemSheet: true,
        PantryRow: { props: ['item'], template: '<p class="row">{{ item.name }}</p>' },
        SearchDock: {
          props: ['modelValue'],
          template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
        }
      }
    }
  });
  return {
    items,
    rows: () => page.findAll('.row').map((r) => r.text()),
    type: (q: string) => page.get('input').setValue(q)
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('Home search', () => {
  it('lists items at home first and keeps rows in place when stock changes, until the query changes', async () => {
    const { items, rows, type } = renderPage([item('Milk', 0), item('Oat milk', 1)]);
    await type('milk');
    expect(rows()).toEqual(['Oat milk', 'Milk']);

    items.value = [item('Milk', 1), item('Oat milk', 1)];
    await nextTick();
    expect(rows()).toEqual(['Oat milk', 'Milk']);

    await type('mil');
    expect(rows()).toEqual(['Milk', 'Oat milk']);
  });
});
