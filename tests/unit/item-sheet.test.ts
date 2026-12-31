import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { computed, ref } from 'vue';
import type { ItemId, LocalDate, PantryItem } from '~~/types/pantry';
import ItemSheet from '../../app/components/pantry/ItemSheet.vue';

vi.mock('~~/utils/seasons/calendar', () => ({
  SEASON_CALENDAR: [{ name: 'Grünkohl', aliases: ['Kale'], kind: 'vegetable', season: { from: 11, to: 2 } }]
}));

const salt: PantryItem = {
  id: 'salt' as ItemId,
  name: 'Salt',
  aliases: [],
  tags: [],
  unit: 'count',
  default_amount: 1,
  shelf_life_days: null,
  season: null, recurrence: null, staple: false,
  amount: 1,
  to_buy: 0,
  best_before: null
};
const cream: PantryItem = { ...salt, id: 'cream' as ItemId, name: 'Cream', amount: 0.333334, to_buy: 0.5 };

function renderSheet(
  props: { id: ItemId | null; creating?: boolean; initialName?: string },
  stubs: Record<string, object> = {}
) {
  const ops = {
    createItem: vi.fn(async () => 'new' as ItemId),
    editItem: vi.fn(async () => ({ commands: [], sheet: null })),
    // A merge cannot be undone, so the real op resolves with no handle.
    merge: vi.fn(async () => null)
  };
  const items = ref<PantryItem[]>([salt, cream]);
  vi.stubGlobal('usePantry', () => ({
    view: computed(() => ({ byId: (id: ItemId) => items.value.find((i) => i.id === id), history: () => [] })),
    search: (query: string) => (query ? items.value.map((item) => ({ item })) : []),
    ops,
    tagOptions: ref([{ kind: 'place', name: 'Fridge' }]),
    today: ref('2026-12-22' as LocalDate)
  }));
  vi.stubGlobal('usePantryAction', () => vi.fn());
  const passthrough = { template: '<div><slot /></div>' };
  const sheet = mount(ItemSheet, {
    props: { id: null },
    global: {
      stubs: {
        Drawer: passthrough,
        DrawerContent: passthrough,
        DrawerHeader: passthrough,
        DrawerTitle: passthrough,
        DrawerDescription: passthrough,
        Collapsible: passthrough,
        CollapsibleTrigger: passthrough,
        CollapsibleContent: passthrough,
        Button: { template: '<button><slot /></button>' },
        Input: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
        },
        NuxtLink: passthrough,
        TagCombobox: true,
        AlertDialogRoot: true,
        Switch: true,
        ...stubs
      }
    }
  });
  return { sheet, ops, items, open: () => sheet.setProps(props) };
}

const begin = (sheet: ReturnType<typeof mount>) => sheet.get<HTMLSelectElement>('select[aria-label="Season begins"]');
const end = (sheet: ReturnType<typeof mount>) => sheet.get<HTMLSelectElement>('select[aria-label="Season ends"]');

afterEach(() => vi.unstubAllGlobals());

describe('item editor season', () => {
  it("fills a new item's season from the calendar and saves it", async () => {
    const { sheet, ops, open } = renderSheet({ id: null, creating: true, initialName: 'kale' });
    await open();

    expect([begin(sheet).element.value, end(sheet).element.value]).toEqual(['11', '2']);
    expect(sheet.text()).toContain('Filled from the season calendar');
    await sheet.get('form').trigger('submit');
    await flushPromises();

    expect(ops.createItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'kale', season: { from: 11, to: 2 } }));
  });

  it('keeps a cleared season cleared while the name changes', async () => {
    const { sheet, ops, open } = renderSheet({ id: null, creating: true, initialName: 'Kale' });
    await open();
    await sheet
      .findAll('button')
      .find((b) => b.text() === 'No season')!
      .trigger('click');
    await sheet.get('input').setValue('Grünkohl');

    expect(begin(sheet).element.value).toBe('');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.createItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'Grünkohl', season: null }));
  });

  it('sets a season by hand on an existing item', async () => {
    const { sheet, ops, open } = renderSheet({ id: salt.id });
    await open();
    expect(begin(sheet).element.value).toBe('');

    await begin(sheet).setValue('6');
    expect(end(sheet).element.value).toBe('6');
    await end(sheet).setValue('9');
    await sheet.get('form').trigger('submit');
    await flushPromises();

    expect(ops.editItem).toHaveBeenCalledWith(salt.id, expect.objectContaining({ season: { from: 6, to: 9 } }));
  });
});

const field = (sheet: ReturnType<typeof mount>, label: string) =>
  sheet.get<HTMLInputElement>(`input[aria-label="${label}"]`);
const saveButton = (sheet: ReturnType<typeof mount>) =>
  sheet.findAll('button').find((b) => b.text() === 'Save changes')!;

describe('item editor amounts', () => {
  it('shows fractions and saves typed fractions and decimal commas', async () => {
    const { sheet, ops, open } = renderSheet({ id: cream.id });
    await open();
    expect(field(sheet, 'Amount at home').element.value).toBe('⅓');
    expect(field(sheet, 'Amount to buy').element.value).toBe('½');

    await field(sheet, 'Amount at home').setValue('1 1/2');
    await field(sheet, 'Amount to buy').setValue('0,25');
    await field(sheet, 'Default amount').setValue('⅔');
    await sheet.get('form').trigger('submit');
    await flushPromises();

    expect(ops.editItem).toHaveBeenCalledWith(
      cream.id,
      expect.objectContaining({ amount: 1.5, to_buy: 0.25, default_amount: 0.666667 })
    );
  });

  it('leaves an amount alone when its field was, so its rounded text is never saved', async () => {
    const { sheet, ops, open } = renderSheet({ id: cream.id });
    await open();
    await sheet.get('form').trigger('submit');
    await flushPromises();

    const [, fields] = ops.editItem.mock.calls[0] as unknown as [ItemId, Record<string, unknown>];
    expect(fields).toMatchObject({ default_amount: 1 });
    expect(fields).not.toHaveProperty('amount');
    expect(fields).not.toHaveProperty('to_buy');
    expect(fields).not.toHaveProperty('best_before');
  });

  it('follows stock a member changes while the sheet is open, and does not save the old amount back', async () => {
    const { sheet, ops, items, open } = renderSheet({ id: salt.id });
    await open();
    items.value = [{ ...salt, amount: 4, best_before: '2026-12-24' as LocalDate }, cream];
    await flushPromises();
    expect(field(sheet, 'Amount at home').element.value).toBe('4');

    await sheet.get('input').setValue('Sea salt');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    const [, fields] = ops.editItem.mock.calls[0] as unknown as [ItemId, Record<string, unknown>];
    expect(fields).toMatchObject({ name: 'Sea salt' });
    expect(fields).not.toHaveProperty('amount');
    expect(fields).not.toHaveProperty('best_before');
  });

  it('steps an amount by one, and never below zero', async () => {
    const { sheet, open } = renderSheet({ id: salt.id });
    await open();
    const tap = (label: string) => sheet.get(`button[aria-label="${label}"]`).trigger('click');
    await tap('More: Amount at home');
    expect(field(sheet, 'Amount at home').element.value).toBe('2');
    for (let i = 0; i < 3; i++) await tap('Less: Amount at home');
    expect(field(sheet, 'Amount at home').element.value).toBe('0');
  });

  it('saves zero at home and zero to buy', async () => {
    const { sheet, ops, open } = renderSheet({ id: cream.id });
    await open();
    await field(sheet, 'Amount at home').setValue('0');
    await field(sheet, 'Amount to buy').setValue('0');
    await sheet.get('form').trigger('submit');
    await flushPromises();

    expect(ops.editItem).toHaveBeenCalledWith(cream.id, expect.objectContaining({ amount: 0, to_buy: 0 }));
  });

  it('flags an amount it cannot read and does not save', async () => {
    const { sheet, ops, open } = renderSheet({ id: cream.id });
    await open();
    await field(sheet, 'Amount at home').setValue('a third');

    expect(field(sheet, 'Amount at home').attributes('aria-invalid')).toBe('true');
    expect(sheet.get('[role="alert"]').text()).toContain('1/3');
    expect(saveButton(sheet).attributes('disabled')).toBeDefined();
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.editItem).not.toHaveBeenCalled();
  });
});

describe('item editor actions', () => {
  it('offers to save only once something changed', async () => {
    const { sheet, open } = renderSheet({ id: salt.id });
    await open();
    expect(saveButton(sheet)).toBeUndefined();
    await sheet.get('input').setValue('Sea salt');
    expect(saveButton(sheet).attributes('disabled')).toBeUndefined();
    await sheet.get('input').setValue('   ');
    expect(saveButton(sheet).attributes('disabled')).toBeDefined();
  });

  it('closes after a merge, so the merged item cannot be saved over the one it joined', async () => {
    const { sheet, ops, open } = renderSheet({ id: salt.id });
    await open();
    const button = (text: string) => sheet.findAll('button').find((b) => b.text().startsWith(text))!;
    await button('Merge into').trigger('click');
    await sheet.get('input[aria-label="Find merge target"]').setValue('cream');
    await button('Merge into Cream').trigger('click');
    await flushPromises();
    expect(ops.merge).toHaveBeenCalledWith(salt.id, cream.id);
    expect(sheet.emitted('close')).toHaveLength(1);
  });

  it('puts a new item away with one tap on a place', async () => {
    const { sheet, ops, open } = renderSheet({ id: null, creating: true, initialName: 'Milk' });
    await open();
    await sheet
      .findAll('button[aria-pressed]')
      .find((b) => b.text() === 'Fridge')!
      .trigger('click');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Milk', amount: 1, tags: [{ kind: 'place', name: 'Fridge' }] })
    );
  });
});

describe('item editor recurring date', () => {
  const button = (sheet: ReturnType<typeof mount>, label: string) => sheet.get(`button[aria-label="${label}"]`);

  it('starts a new item one interval from today, and follows the interval until a date is picked', async () => {
    const { sheet, ops, open } = renderSheet({ id: null, creating: true, initialName: 'Contact lenses' });
    await open();
    await button(sheet, 'Every 1 month').trigger('click');
    expect(field(sheet, 'Next date').element.value).toBe('2027-01-22');
    await button(sheet, 'Every 2 weeks').trigger('click');
    expect(field(sheet, 'Next date').element.value).toBe('2027-01-05');
    await field(sheet, 'Next date').setValue('2027-01-31');
    await button(sheet, 'Every 1 month').trigger('click');

    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ recurrence: { start: '2027-01-31', every: 1, unit: 'month' } })
    );
  });

  it('changes the interval from the next date on, and ignores one it cannot use', async () => {
    const { sheet, ops, items, open } = renderSheet({ id: salt.id });
    items.value = [{ ...salt, recurrence: { start: '2026-11-01' as LocalDate, every: 1, unit: 'month' } }];
    await open();
    expect(field(sheet, 'Next date').element.value).toBe('2027-01-01');
    await field(sheet, 'Repeat every').setValue('0');
    await field(sheet, 'Repeat every').setValue('6');
    await sheet.get<HTMLSelectElement>('select[aria-label="Repeat unit"]').setValue('week');

    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.editItem).toHaveBeenCalledWith(
      salt.id,
      expect.objectContaining({ recurrence: { start: '2027-01-01', every: 6, unit: 'week' } })
    );
  });

  it('leaves the date alone when another field changes, and clears it on request', async () => {
    const recurrence = { start: '2026-11-01' as LocalDate, every: 1, unit: 'month' as const };
    const { sheet, ops, items, open } = renderSheet({ id: salt.id });
    items.value = [{ ...salt, recurrence }];
    await open();
    await sheet.get('input').setValue('Sea salt');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.editItem).toHaveBeenLastCalledWith(salt.id, expect.objectContaining({ recurrence }));

    await button(sheet, 'Stop recurring').trigger('click');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.editItem).toHaveBeenLastCalledWith(salt.id, expect.objectContaining({ recurrence: null }));
  });
});

describe('item editor staple', () => {
  const Switch = {
    props: ['checked'],
    emits: ['update:checked'],
    template: '<button type="button" role="switch" @click="$emit(\'update:checked\', !checked)" />'
  };
  const toggle = (sheet: ReturnType<typeof mount>, label: string) =>
    sheet.get(`[role="switch"][aria-label="${label}"]`).trigger('click');

  it('swaps the amounts for at home and to buy, and lists it when it is gone', async () => {
    const { sheet, ops, open } = renderSheet({ id: salt.id }, { Switch });
    await open();
    await field(sheet, 'Amount at home').setValue('abc');
    await toggle(sheet, 'Staple');
    expect(sheet.find('input[aria-label="Amount at home"]').exists()).toBe(false);
    expect(sheet.find('input[aria-label="Default amount"]').exists()).toBe(false);

    await toggle(sheet, 'At home');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    expect(ops.editItem).toHaveBeenCalledWith(salt.id, expect.objectContaining({ staple: true, amount: 0, to_buy: 1 }));
  });

  it('leaves the stock alone when only the switch changed', async () => {
    const { sheet, ops, open } = renderSheet({ id: salt.id }, { Switch });
    await open();
    await toggle(sheet, 'Staple');
    await toggle(sheet, 'At home');
    await toggle(sheet, 'At home');
    await sheet.get('form').trigger('submit');
    await flushPromises();
    const saved = (ops.editItem.mock.calls as unknown[][])[0]![1];
    expect(saved).toMatchObject({ staple: true });
    expect(saved).not.toHaveProperty('amount');
    expect(saved).not.toHaveProperty('to_buy');
  });
});
