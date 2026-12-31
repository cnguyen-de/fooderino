import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { computed, nextTick, ref } from 'vue';
import type { ItemId, LocalDate, PantryItem } from '~~/types/pantry';
import Shop from '../../app/components/tabs/ShopTab.vue';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../app/components/ui/collapsible';

const item = (name: string, over: Partial<PantryItem> = {}): PantryItem => ({
  id: name as ItemId,
  name,
  aliases: [],
  tags: [],
  unit: 'count',
  default_amount: 1,
  shelf_life_days: null,
  season: null, recurrence: null, staple: false,
  amount: 0,
  to_buy: 0,
  best_before: null,
  ...over
});

async function renderPage(probablyNeed: PantryItem[], daysLeft?: number) {
  const search = vi.fn(() => []);
  const ops = { addToShopping: vi.fn(async () => null), dismiss: vi.fn(async () => null) };
  vi.stubGlobal('usePantry', () => ({
    view: computed(() => ({
      shopping: { byStore: [], probablyNeed: probablyNeed.map((i) => ({ item: i, qty: 2, days_left: daysLeft })), ranOut: [], bag: [] }
    })),
    search,
    ops,
    historyComplete: ref(true),
    today: ref('2026-12-08' as LocalDate)
  }));
  vi.stubGlobal('usePantryAction', () => (work: () => Promise<unknown>) => work());
  const page = mount(Shop, {
    props: { active: true },
    attachTo: document.body,
    global: {
      components: { Collapsible, CollapsibleContent, CollapsibleTrigger },
      stubs: {
        NuxtLayout: { template: '<div><slot /></div>' },
        NuxtLink: { template: '<a><slot /></a>' },
        Button: { template: '<button type="button"><slot /></button>' },
        SearchDock: { template: '<input @input="$emit(\'update:modelValue\', $event.target.value)" />' },
        ItemSheet: true,
        UnpackSheet: true
      }
    }
  });
  await nextTick();
  return { page, ops, search };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('Shop page', () => {
  it('folds the probably-need suggestions until the trigger is clicked', async () => {
    const { page, ops } = await renderPage([item('Milk'), item('Eggs')]);
    const trigger = page.findAll('button[aria-controls]').find((b) => b.text().startsWith('Probably need'))!;

    expect(trigger.text()).toBe('Probably need (2)');
    expect(trigger.attributes('aria-expanded')).toBe('false');
    expect(page.text()).toContain('From purchase history');
    expect(page.text()).not.toContain('Milk');

    await trigger.trigger('click');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(page.text()).toContain('Milk');
    expect(page.text()).toContain('Eggs');

    const add = page.findAll('button').find((b) => b.attributes('aria-label') === 'Add 2 Milk to shopping list')!;
    await add.trigger('click');
    expect(ops.addToShopping).toHaveBeenCalledWith('Milk', 2);
  });

  it('says when a recurring item is due', async () => {
    const { page } = await renderPage([item('Contact lenses')], 3);
    const trigger = page.findAll('button[aria-controls]').find((b) => b.text().startsWith('Probably need'))!;
    await trigger.trigger('click');
    expect(page.text()).toContain('Due soon');
    expect(page.text()).toContain('In 3 days');
  });

  it('searches with items that ran out first', async () => {
    const { page, search } = await renderPage([]);
    await page.get('input').setValue('milk');
    expect(search).toHaveBeenLastCalledWith('milk', 'out');
  });

  it('hides the section when there are no suggestions', async () => {
    const { page } = await renderPage([]);
    expect(page.text()).not.toContain('Probably need');
  });
});
