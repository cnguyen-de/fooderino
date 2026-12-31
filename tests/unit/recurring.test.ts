import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref, watch } from 'vue';
import { flushPromises } from '@vue/test-utils';
import type { ItemId, LocalDate, Recurrence } from '~~/types/pantry';
import { buildPantryView, DEFAULT_RULES, isRecurrence, leadDays, localDate, nextOccurrence, runId } from '~~/utils/pantry';
import { parseImport } from '~~/utils/export';
import { useRecurring } from '../../app/composables/useRecurring';
import { FakeServer, HOUSEHOLD } from '../support/fake-server';
import { makeDevice, project, type Device } from '../support/device';

const monthly = (start: string): Recurrence => ({ start: localDate(start), every: 1, unit: 'month' });

describe('recurring dates', () => {
  it.each([
    [monthly('2027-01-31'), '2027-01-30', '2027-01-31'],
    [monthly('2027-01-31'), '2027-01-31', '2027-02-28'],
    [monthly('2027-01-31'), '2027-02-28', '2027-03-31'],
    [monthly('2027-01-15'), '2028-01-14', '2028-01-15'],
    [{ ...monthly('2026-11-30'), every: 3 }, '2026-12-31', '2027-02-28'],
    [{ start: localDate('2026-12-28'), every: 2, unit: 'week' } as Recurrence, '2027-01-11', '2027-01-25'],
    [{ start: localDate('2026-12-28'), every: 10, unit: 'day' } as Recurrence, '2027-01-06', '2027-01-07']
  ])('%o has its first date after %s on %s', (r, day, next) => {
    expect(nextOccurrence(r, localDate(day))).toBe(next);
  });

  it('suggests a monthly item a week ahead, and a weekly one only just before', () => {
    expect(leadDays(monthly('2027-01-01'))).toBe(7);
    expect(leadDays({ ...monthly('2027-01-01'), unit: 'week' })).toBe(2);
    expect(leadDays({ ...monthly('2027-01-01'), unit: 'day' })).toBe(0);
  });

  it('refuses what the server would', () => {
    const r = monthly('2027-01-31');
    expect(isRecurrence(r)).toBe(true);
    for (const bad of [{ every: 0 }, { every: 1.5 }, { every: 366 }, { unit: 'year' }, { start: '2027-02-30' }, { x: 1 }])
      expect(isRecurrence({ ...r, ...bad })).toBe(false);
  });

  it('gives each item, date and step its own command id, a valid uuid', () => {
    const items = ['ffffffff-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'] as ItemId[];
    const dates = ['2027-01-31', '2027-02-28'] as LocalDate[];
    const ids = items.flatMap((i) => dates.flatMap((d) => [runId(i, d, 'list'), runId(i, d, 'bin')]));
    expect(new Set(ids).size).toBe(8);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-0000-4000-8000-000000000001$/);
  });
});

const ANN = 'aaaaaaaa-0000-4000-8000-000000000001';
const BEN = 'bbbbbbbb-0000-4000-8000-000000000001';

/** Two phones of one household, with a clock the test sets. */
async function household() {
  const server = new FakeServer();
  const clock = { now: new Date(2027, 0, 1, 12) };
  const phone = (who: string) => makeDevice(server.transport(who), HOUSEHOLD, () => clock.now);
  const go = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    clock.now = new Date(y!, m! - 1, d!, 12);
  };
  const view = async (d: Device) => {
    const { snapshot, events } = await project(d.db);
    const day = localDate(clock.now.toLocaleDateString('sv'));
    return buildPantryView({ snapshot, events, today: day, rules: DEFAULT_RULES, historyComplete: true });
  };
  const need = async (d: Device) =>
    (await view(d)).shopping.probablyNeed.map(({ item, qty, days_left }) => [item.name, qty, days_left]);
  return { server, go, view, need, ann: await phone(ANN), ben: await phone(BEN) };
}
type Home = Awaited<ReturnType<typeof household>>;

const lenses = async ({ ann }: Home, amount = 1) =>
  (await ann.ops.createItem({ name: 'Lenses', amount, default_amount: 2, recurrence: monthly('2027-02-01') }))!;

async function buy(d: Device, id: ItemId, qty: number, unpack = true) {
  await d.ops.tick(id, qty);
  const line = [...(await project(d.db)).snapshot.bag.values()].find((b) => b.state === 'open')!;
  if (unpack) await d.ops.unpack([{ bag_id: line.id }]);
}

describe('recurring items', () => {
  it('suggests the item close to its date, then throws out the old stock and lists it on the day', async () => {
    const h = await household();
    const id = await lenses(h);
    expect(await h.need(h.ann)).toEqual([]);
    h.go('2027-01-25');
    expect(await h.need(h.ann)).toEqual([['Lenses', 2, 7]]);
    expect(await h.ann.ops.runRecurring()).toEqual({ listed: [], binned: [], undo: null });

    h.go('2027-02-01');
    expect((await h.view(h.ann)).due.map((i) => i.id)).toEqual([id]);
    const run = await h.ann.ops.runRecurring();
    expect(run).toMatchObject({ listed: ['Lenses'], binned: ['Lenses'] });
    expect(await h.ann.item(id)).toMatchObject({ amount: 0, to_buy: 2, deleted_at: null });
    expect((await h.view(h.ann)).due).toEqual([]);

    await h.ann.ops.undo(run.undo!);
    expect(await h.ann.item(id)).toMatchObject({ amount: 1, to_buy: 0 });
    expect(await h.ann.ops.runRecurring()).toEqual({ listed: [], binned: [], undo: null });
  });

  it('comes round again on the next date', async () => {
    const h = await household();
    const id = await lenses(h);
    h.go('2027-02-01');
    await h.ann.ops.runRecurring();
    await buy(h.ann, id, 2);
    await h.ann.engine.sync('full');
    h.go('2027-02-28');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ undo: null });
    h.go('2027-03-01');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ listed: ['Lenses'] });
    expect(await h.ann.item(id)).toMatchObject({ amount: 0, to_buy: 2 });
  });

  it('handles a date once when two phones both run it, even after the item was bought again', async () => {
    const h = await household();
    const id = await lenses(h);
    await h.ann.engine.sync('full');
    await h.ben.engine.sync('full');
    h.go('2027-02-01');
    await h.ben.ops.runRecurring();

    await h.ann.ops.runRecurring();
    await buy(h.ann, id, 2);
    await h.ann.engine.sync('full');
    await h.ben.engine.sync('full');

    expect(h.server.items.get(id)).toMatchObject({ amount: 2, to_buy: 0 });
    expect(await h.ben.item(id)).toMatchObject({ amount: 2, to_buy: 0 });
    expect([...h.ann.notices, ...h.ben.notices]).toEqual([]);
  });

  it('keeps a replacement bought early and removes only the old stock', async () => {
    const h = await household();
    const id = await lenses(h);
    h.go('2027-01-28');
    await buy(h.ann, id, 2);
    expect(await h.need(h.ann)).toEqual([]);
    h.go('2027-02-01');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ listed: [], binned: ['Lenses'] });
    expect(await h.ann.item(id)).toMatchObject({ amount: 2, to_buy: 0 });
  });

  it('keeps one added at home by hand, but not one whose purchase was undone', async () => {
    const h = await household();
    const added = await lenses(h);
    const undone = (await h.ann.ops.createItem({ name: 'Filter', amount: 1, recurrence: monthly('2027-02-01') }))!;
    h.go('2027-01-28');
    await h.ann.ops.addStock(added, 1);
    await h.ann.ops.undo((await h.ann.ops.addStock(undone, 1))!);
    h.go('2027-02-01');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ listed: ['Filter'] });
    expect(await h.ann.item(added)).toMatchObject({ amount: 1, to_buy: 0 });
    expect(await h.ann.item(undone)).toMatchObject({ amount: 0, to_buy: 1 });
  });

  it('does not list what is in the bag, and leaves an amount already listed as it is', async () => {
    const h = await household();
    const bagged = await lenses(h);
    const listed = (await h.ann.ops.createItem({ name: 'Filter', to_buy: 5, recurrence: monthly('2027-02-01') }))!;
    h.go('2027-01-31');
    await buy(h.ann, bagged, 2, false);
    h.go('2027-02-01');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ listed: [], binned: ['Lenses'] });
    expect(await h.ann.item(bagged)).toMatchObject({ amount: 0, to_buy: 0 });
    expect(await h.ann.item(listed)).toMatchObject({ to_buy: 5 });
  });

  it('handles dates missed while nobody opened the app once', async () => {
    const h = await household();
    const id = await lenses(h);
    h.go('2027-05-10');
    expect(await h.need(h.ann)).toEqual([['Lenses', 2, -9]]);
    await h.ann.ops.runRecurring();
    expect(await h.ann.item(id)).toMatchObject({ amount: 0, to_buy: 2 });
    expect(await h.ann.ops.runRecurring()).toMatchObject({ undo: null });
  });

  it('hides a skipped suggestion, and still lists the item on its date', async () => {
    const h = await household();
    const id = await lenses(h);
    h.go('2027-01-26');
    await h.ann.ops.dismiss(id);
    expect(await h.need(h.ann)).toEqual([]);
    h.go('2027-02-01');
    expect(await h.ann.ops.runRecurring()).toMatchObject({ listed: ['Lenses'] });
  });

  it('goes by its date and not by purchase history', async () => {
    const h = await household();
    const id = await lenses(h, 0);
    for (const day of ['2027-01-02', '2027-01-04', '2027-01-06']) {
      h.go(day);
      await buy(h.ann, id, 1);
    }
    await h.ann.ops.useUp(id, 3);
    h.go('2027-01-20');
    expect(await h.need(h.ann)).toEqual([]);
    expect((await h.view(h.ann)).shopping.ranOut.map((i) => i.name)).toEqual(['Lenses']);
  });

  it('starts a past date at the next one, so saving or importing it never clears stock', async () => {
    const h = await household();
    const { items } = parseImport({
      version: 3,
      recipes: [],
      items: [{ name: 'Old', amount: 3, recurrence: monthly('2026-10-01') }, { name: 'Bad', recurrence: { every: 1 } }]
    })!;
    expect(items.map((i) => i.recurrence)).toEqual([monthly('2026-10-01'), null]);
    const id = (await h.ann.ops.createItem(items[0]!))!;
    expect(await h.ann.item(id)).toMatchObject({ recurrence: monthly('2027-02-01') });
    expect(await h.ann.ops.runRecurring()).toMatchObject({ undo: null });

    await h.ann.ops.editItem(id, { recurrence: { ...monthly('2026-12-31'), every: 2, unit: 'week' } });
    expect(await h.ann.item(id)).toMatchObject({ amount: 3, recurrence: { start: '2027-01-14', every: 2, unit: 'week' } });
    await expect(h.ann.ops.editItem(id, { recurrence: { ...monthly('2027-02-01'), every: 0 } })).rejects.toThrow(RangeError);
  });

  it('syncs to the other phone and stays through an unrelated edit', async () => {
    const h = await household();
    const id = await lenses(h);
    await h.ann.engine.sync('full');
    await h.ben.engine.sync('full');
    h.go('2027-02-01');
    await h.ben.ops.editItem(id, { name: 'Contact lenses', recurrence: monthly('2027-02-01') });
    await h.ben.engine.sync('full');
    expect(h.server.items.get(id)).toMatchObject({ name: 'Contact lenses', recurrence: monthly('2027-02-01') });
    expect((await h.view(h.ben)).due).toHaveLength(1);
  });
});

describe('the background check', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('waits for a sync finished today, then runs once and says what it did', async () => {
    const due = ref([{ id: 'lenses' }]);
    const status = ref('idle');
    const lastSyncedAt = ref<string | null>(null);
    const today = ref('2027-02-01');
    const runRecurring = vi.fn(async () => {
      due.value = [];
      return { listed: ['Lenses'], binned: ['Lenses'], undo: { commands: [], sheet: null } };
    });
    const said: (string | undefined)[] = [];
    vi.stubGlobal('computed', computed);
    vi.stubGlobal('watch', watch);
    vi.stubGlobal('useSyncEngine', () => ({ status, lastSyncedAt }));
    vi.stubGlobal('usePantry', () => ({
      view: computed(() => ({ due: due.value })), ops: { runRecurring }, today, historyComplete: ref(true)
    }));
    vi.stubGlobal('usePantryAction', () => async (work: () => Promise<unknown>, text: () => string | undefined) => {
      await work();
      said.push(text());
    });
    useRecurring();
    // A phone woken from the night before has not heard from the others yet.
    lastSyncedAt.value = new Date(2027, 0, 31, 22).toISOString();
    await nextTick();
    status.value = 'syncing';
    lastSyncedAt.value = new Date(2027, 1, 1, 8).toISOString();
    await nextTick();
    expect(runRecurring).not.toHaveBeenCalled();

    status.value = 'idle';
    await flushPromises();
    expect(runRecurring).toHaveBeenCalledTimes(1);
    expect(said).toEqual(['Lenses due again, added to your list']);
  });
});
