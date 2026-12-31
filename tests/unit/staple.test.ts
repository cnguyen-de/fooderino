import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import type { BagId, ItemId, PantryItem } from '~~/types/pantry';
import { buildActivity } from '~~/utils/activity';
import { checkCook, checkIngredient, createCookOps, ingredientStatus, planCook, type PantryLookup } from '~~/utils/cook';
import { parseImport, buildExportPayload } from '~~/utils/export';
import { atHomeText, buildPantryView, DEFAULT_RULES, localDate } from '~~/utils/pantry';
import { readDeviceRows } from '~~/utils/pantry-projection';
import PantryRow from '../../app/components/pantry/PantryRow.vue';
import { FakeServer, HOUSEHOLD } from '../support/fake-server';
import { makeDevice, project, type Device } from '../support/device';

const ANN = 'aaaaaaaa-0000-4000-8000-000000000001';
const phone = (now?: () => Date) => makeDevice(new FakeServer().transport(ANN), HOUSEHOLD, now);
const garlic = async (d: Device, over = {}) =>
  (await d.ops.createItem({ name: 'Garlic', amount: 1, staple: true, ...over }))!;
const openBag = async (d: Device): Promise<BagId> =>
  [...(await project(d.db)).snapshot.bag.values()].find((b) => b.state === 'open')!.id;

describe('staples', () => {
  it('goes on the list when used up, and one undo reverses both', async () => {
    const d = await phone();
    const id = await garlic(d, { default_amount: 4 });
    const handle = await d.ops.useUp(id);
    expect(await d.item(id)).toMatchObject({ amount: 0, to_buy: 1 });
    await d.ops.undo(handle!);
    expect(await d.item(id)).toMatchObject({ amount: 1, to_buy: 0 });
  });

  it('is gone in one tap however much was bought', async () => {
    const d = await phone();
    const id = await garlic(d);
    await d.ops.tick(id, 3);
    await d.ops.unpack([{ bag_id: await openBag(d) }]);
    await d.ops.bin(id);
    expect(await d.item(id)).toMatchObject({ amount: 0, to_buy: 1 });
    expect(await d.ops.useUp(id)).toBeNull();
    expect(d.notices).toEqual([]);
  });

  it('is not listed again when it is listed or in the bag already', async () => {
    const d = await phone();
    const id = await garlic(d);
    await d.ops.addToShopping(id);
    expect(await d.ops.addToShopping(id)).toBeNull();
    await d.ops.tick(id);
    await d.ops.useUp(id);
    expect(await d.item(id)).toMatchObject({ amount: 0, to_buy: 0 });
    await d.ops.unpack([{ bag_id: await openBag(d) }]);
    expect((await d.item(id))!.amount).toBeGreaterThan(0);
  });

  it('comes off the list, without its old date, when marked at home', async () => {
    const d = await phone();
    const id = await garlic(d, { best_before: localDate('2026-01-01') });
    await d.ops.useUp(id);
    await d.ops.addStock(id, 1);
    expect(await d.item(id)).toMatchObject({ amount: 1, to_buy: 0, best_before: null });
    expect(await d.ops.addStock(id, 1)).toBeNull();
  });

  it('can be switched on and off for an item, keeping its stock', async () => {
    const d = await phone();
    const id = (await d.ops.createItem({ name: 'Ginger', amount: 3 }))!;
    const handle = await d.ops.editItem(id, { staple: true });
    expect(await d.item(id)).toMatchObject({ staple: true, amount: 3 });
    await d.ops.undo(handle!);
    expect(await d.item(id)).toMatchObject({ staple: false, amount: 3 });
  });

  it('survives an export and import', async () => {
    const d = await phone();
    await garlic(d);
    const items = [...(await project(d.db)).snapshot.items.values()];
    const payload = buildExportPayload({ household: null, items, recipes: [], now: '2026-12-31T00:00:00Z' });
    expect(parseImport(payload)!.items[0]).toMatchObject({ name: 'Garlic', staple: true });
  });

  it('is not suggested from purchase history, but shows as ran out once skipped on the list', async () => {
    const clock = { now: new Date(2026, 9, 1, 12) };
    const d = await phone(() => clock.now);
    const ids = [await garlic(d, { amount: 0 }), (await d.ops.createItem({ name: 'Milk' }))!];
    for (const day of [1, 8, 15]) {
      clock.now = new Date(2026, 9, day, 12);
      for (const id of ids) {
        await d.ops.tick(id, 3);
        await d.ops.unpack([{ bag_id: await openBag(d) }]);
      }
    }
    await d.ops.useUp(ids[1]!, 8);
    const shopping = async () => {
      const { snapshot, events } = await project(d.db);
      const today = localDate('2026-11-15');
      return buildPantryView({ snapshot, events, today, rules: DEFAULT_RULES, historyComplete: true }).shopping;
    };
    expect((await shopping()).probablyNeed.map((p) => p.item.name)).toEqual(['Milk']);
    await d.ops.useUp(ids[0]!);
    await d.ops.editItem(ids[0]!, { to_buy: 0 });
    expect((await shopping()).ranOut.map((i) => i.name)).toEqual(['Garlic']);
  });

  it('reads without amounts in the activity log', async () => {
    const d = await phone();
    const id = await garlic(d);
    await d.ops.useUp(id);
    await d.ops.addStock(id, 1);
    const rows = await readDeviceRows(d.db, { events: true });
    const { snapshot, events } = await project(d.db);
    const log = buildActivity({ items: snapshot.items, events, log: rows.log, commands: rows.commands });
    expect(log.map((e) => [e.description, e.detail])).toEqual(
      expect.arrayContaining([
        ['Used up', ''],
        ['Adjusted stock', 'At home']
      ])
    );
  });
});

describe('cooking with a staple', () => {
  const lookupOf = (item: PantryItem): PantryLookup => ({
    byId: (id) => (id === item.id ? item : undefined),
    search: () => [{ match: 'exact', via: 'name', item }]
  });
  const ingredient = { name: 'Garlic', item_id: null, qty: { amount: 5, unit: 'count' as const } };

  it('counts as enough while it is at home, and is never taken', async () => {
    const d = await phone();
    const id = await garlic(d);
    const lookup = lookupOf((await d.item(id))!);
    expect(ingredientStatus(ingredient, lookup).stock).toBe('enough');
    const plan = planCook([ingredient], lookup);
    expect(plan[0]).toMatchObject({ include: true, qty: '0' });
    expect(checkCook(plan, lookup)).toEqual({ ok: true, uses: [] });
    expect(checkIngredient({ name: 'Garlic', item_id: id, amount: 'x', unit: 'count' }, lookup)).toEqual({
      ok: true,
      ingredient: { name: 'Garlic', item_id: id, qty: null },
      use: null
    });
    expect(await d.ops.useItems([{ id, qty: 5 }])).toBeNull();
    expect(await d.item(id)).toMatchObject({ amount: 1, to_buy: 0 });
  });

  it('is listed once when a recipe misses it, whatever the recipe asks for', async () => {
    const d = await phone();
    const id = await garlic(d, { amount: 0 });
    const cook = createCookOps({ db: d.db, pantry: d.ops });
    const recipe = await cook.saveRecipe({ name: 'Aioli', kind: 'dish', ingredients: [ingredient], instructions: '' });
    expect(await cook.addMissingToShopping(recipe)).toBe(1);
    expect(await d.item(id)).toMatchObject({ to_buy: 1 });
  });
});

describe('staple row', () => {
  const row = (amount: number, to_buy = 0, props = {}) => {
    const item = { id: 'g' as ItemId, name: 'Garlic', unit: 'count', staple: true, amount, to_buy } as PantryItem;
    const wrapper = mount(PantryRow, {
      props: { item, ...props },
      global: { stubs: { Button: { template: '<button type="button"><slot /></button>' } } }
    });
    const button = (label: string) => wrapper.findAll('button').find((b) => b.attributes('aria-label') === label);
    return { wrapper, button };
  };

  it('has one toggle and no amount', async () => {
    const home = row(3);
    expect(home.wrapper.text()).toBe('Garlic');
    await home.button('Garlic is used up')!.trigger('click');
    expect(home.wrapper.emitted('action')).toHaveLength(1);

    const out = row(0, 1);
    await out.button('Garlic is at home')!.trigger('click');
    expect(out.wrapper.emitted('add')).toHaveLength(1);
    expect(out.button('Garlic is on the shopping list')!.attributes('disabled')).toBeDefined();
  });

  it('shows no quantity in Shopping', () => {
    expect(row(0, 1, { shop: true }).wrapper.text()).toBe('Garlic');
  });

  it('says whether it is at home', () => {
    expect(atHomeText({ amount: 3, unit: 'count', staple: true })).toBe('At home');
    expect(atHomeText({ amount: 0, unit: 'count', staple: true })).toBe('None at home');
    expect(atHomeText({ amount: 2, unit: 'count', staple: false })).toBe('2 at home');
  });
});
