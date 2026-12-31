import type {
  BagId,
  Command,
  CommandId,
  CommandKind,
  CreateMetadata,
  HouseholdId,
  Instant,
  Item,
  ItemId,
  ItemMetadata,
  ItemEvent,
  ItemSheet,
  LocalDate,
  Recurrence,
  Snapshot,
  Stock,
  Tag,
  Unit
} from '~~/types/pantry';
import type { Season } from '~~/types/season';
import type { PendingSheet, QueuedCommand, RejectionNotice } from '~~/types/sync';
import type { FooderinoDb } from '~~/utils/db';
import {
  applyCommand,
  defaultQty,
  dueDate,
  isLive,
  isRecurrence,
  localDateOf,
  minDate,
  newId,
  nextOccurrence,
  normalizeAliases,
  normalizeTags,
  oneUse,
  replacement,
  resolveItem,
  roundAmount,
  runId,
  snapUse
} from '~~/utils/pantry';
import { projectPantry, readDeviceRows } from '~~/utils/pantry-projection';
import { isSeason } from '~~/utils/seasons';
import { stampAbove } from '~~/utils/sheets';

/** What `undo` needs to reverse one gesture. Opaque to the UI. */
export interface UndoHandle {
  readonly commands: readonly { readonly id: CommandId; readonly item_id: ItemId }[];
  /** The metadata sheet to restore, when the gesture changed one. */
  readonly sheet: ItemSheet | null;
}

export interface ItemDraft {
  name: string;
  aliases?: string[];
  tags?: Tag[];
  unit?: Unit;
  default_amount?: number;
  shelf_life_days?: number | null;
  season?: Season | null;
  recurrence?: Recurrence | null;
  staple?: boolean;
  amount?: number;
  to_buy?: number;
  best_before?: LocalDate | null;
}

/** Any subset of an item's fields. Metadata goes out as an LWW sheet, `amount` and `best_before` as `set`, `to_buy` as `want`. */
export type ItemEdit = Partial<ItemMetadata & Stock>;

export interface UnpackLine {
  bag_id: BagId;
  /** The date the item has from now on, also when older stock with another date is left. Null clears it; absent keeps it. */
  best_before?: LocalDate | null;
  /** A place tag added to the item if it has none by that name. */
  place?: string;
}

/** What a check of the recurring items changed. */
export interface RecurringRun {
  /** Names of the items put on the shopping list. */
  listed: string[];
  /** Names of the items whose old stock was thrown out. */
  binned: string[];
  undo: UndoHandle | null;
}

export interface PantryOps {
  /** Resolves with the new item's id, or null when the draft was refused. */
  createItem(draft: ItemDraft): Promise<ItemId | null>;
  /** Throws a RangeError when the metadata is invalid, such as a blank name; the edit sheet validates first. */
  editItem(id: ItemId, edit: ItemEdit): Promise<UndoHandle | null>;
  /** Adds to what is at home now, so quick repeated taps each count. A staple is then at home and off the list. */
  addStock(id: ItemId, qty: number): Promise<UndoHandle | null>;
  /**
   * Defaults to 1, or to what is left when that is less. A use within a sliver of what is left takes all of it.
   * A staple is always used up, and goes on the shopping list unless it is there or in the bag already.
   */
  useUp(id: ItemId, qty?: number): Promise<UndoHandle | null>;
  /** Uses several ingredients together, checking their combined quantities before queueing any change. Staples stay at home. */
  useItems(lines: readonly { id: ItemId; qty: number }[]): Promise<UndoHandle | null>;
  /** Like `useUp`, logged as waste. */
  bin(id: ItemId, qty?: number): Promise<UndoHandle | null>;
  /** Sets the listed amount to `qty`. Without one, adds the item's default quantity to the list. A staple is listed once. */
  addToShopping(id: ItemId, qty?: number): Promise<UndoHandle | null>;
  /** Moves `qty` (default: the listed amount, else the default amount) into the bag. */
  tick(id: ItemId, qty?: number): Promise<UndoHandle | null>;
  cancelBag(bagId: BagId): Promise<UndoHandle | null>;
  unpack(lines: readonly UnpackLine[]): Promise<UndoHandle | null>;
  dismiss(id: ItemId): Promise<UndoHandle | null>;
  merge(src: ItemId, into: ItemId): Promise<UndoHandle | null>;
  deleteItem(id: ItemId): Promise<UndoHandle | null>;
  /**
   * Handles every recurring item whose date has come: throws out the old stock and lists the item, unless its
   * replacement is already here. Safe to repeat, on any phone: each date is handled once.
   */
  runRecurring(): Promise<RecurringRun>;
  undo(handle: UndoHandle): Promise<UndoHandle | null>;
  /** Undoes commands by id, newest first, skipping any that were refused, already undone or cannot be undone. */
  undoCommands(ids: readonly CommandId[]): Promise<UndoHandle | null>;
}

/** The tables every pantry op writes in one transaction. A caller that nests an op lists these too. */
export const pantryTables = (db: FooderinoDb) => [db.items, db.bag, db.log, db.commands, db.edits, db.syncState];

export interface PantryOpsOptions {
  db: FooderinoDb;
  /** Called after every write that queued something, to wake the sync engine. */
  notify?: () => void;
  /** Called with commands the local state already refuses; they are not queued. */
  onRejection?: (notices: RejectionNotice[]) => void;
  now?: () => Date;
}

const UNDOABLE: ReadonlySet<CommandKind> = new Set(['use', 'want', 'set', 'tick', 'unpack']);
const META_KEYS = [
  'name',
  'aliases',
  'tags',
  'unit',
  'default_amount',
  'shelf_life_days',
  'season',
  'recurrence',
  'staple'
] as const;

/** Everything one gesture reads: the projected state, and the stamps a sheet edit has to beat. */
interface Ctx {
  state: Snapshot;
  household: HouseholdId;
  at: Instant;
  stamps: ReadonlyMap<ItemId, readonly Instant[]>;
  /** The household's history; empty unless the gesture asked for it. */
  events: readonly ItemEvent[];
}

interface Plan {
  commands: Command[];
  sheet?: PendingSheet<'items'>;
  /** The sheet an undo of this gesture restores. */
  restore?: ItemSheet;
}

function sheetOf(item: Item): ItemSheet {
  const { id, household_id, name, aliases, tags, unit, default_amount, shelf_life_days, season, recurrence } = item;
  const { staple, deleted_at } = item;
  return {
    id,
    household_id,
    name,
    aliases,
    tags,
    unit,
    default_amount,
    shelf_life_days,
    season,
    recurrence,
    staple,
    deleted_at
  };
}

/** The editor hands over a Vue proxy, which IndexedDB cannot store. */
const plainSeason = ({ from, to }: Season): Season => ({ from, to });

const sameRecurrence = (a: Recurrence, b: Recurrence | null) =>
  b !== null && a.start === b.start && a.every === b.every && a.unit === b.unit;

/** A plain copy that starts in the future: a date already past, as in an old export, would count as due at once. */
function futureRecurrence(r: Recurrence, today: LocalDate): Recurrence {
  const { start, every, unit } = r;
  return { start: start > today ? start : nextOccurrence(r, today), every, unit };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function validSheet(s: ItemSheet): boolean {
  return (
    s.name !== '' &&
    (s.unit === 'count' || s.unit === 'gram') &&
    Number.isFinite(s.default_amount) &&
    s.default_amount >= 0 &&
    (s.shelf_life_days === null || (Number.isInteger(s.shelf_life_days) && s.shelf_life_days >= 0)) &&
    (s.season === null || isSeason(s.season)) &&
    (s.recurrence === null || isRecurrence(s.recurrence))
  );
}

function itemSheet(ctx: Ctx, sheet: ItemSheet): PendingSheet<'items'> {
  return { store: 'items', ...sheet, updated_at: stampAbove(ctx.at, ...(ctx.stamps.get(sheet.id) ?? [])) };
}

function undoTarget(state: Snapshot, id: CommandId): ItemId | undefined {
  const inverse = state.log.get(id);
  if (!inverse) return undefined;
  return 'item_id' in inverse ? inverse.item_id : state.bag.get(inverse.bag_id)?.item_id;
}

/** Quantities leave at the precision the reducer keeps. */
function quantize(c: Command): Command {
  switch (c.kind) {
    case 'use':
    case 'want':
      return { ...c, qty: roundAmount(c.qty) };
    case 'tick':
      return { ...c, qty: roundAmount(c.qty), from_list: roundAmount(c.from_list) };
    case 'set':
      return c.amount === undefined ? c : { ...c, amount: roundAmount(c.amount) };
    case 'create': {
      const start = { ...c.start };
      if (start.amount !== undefined) start.amount = roundAmount(start.amount);
      if (start.to_buy !== undefined) start.to_buy = roundAmount(start.to_buy);
      return { ...c, start };
    }
    default:
      return c;
  }
}

export function createPantryOps({
  db,
  notify = () => {},
  onRejection = () => {},
  now = () => new Date()
}: PantryOpsOptions): PantryOps {
  /**
   * One gesture, one transaction: read the device, plan against the projected state,
   * keep the commands that state accepts, and queue them with any sheet edit. Reading
   * inside the transaction serializes rapid taps, so each plans on the one before it.
   */
  async function execute(
    plan: (ctx: Ctx) => Plan | null,
    { events = false } = {}
  ): Promise<{ handle: UndoHandle | null; queued: number }> {
    const notices: RejectionNotice[] = [];
    const tables = events ? [...pantryTables(db), db.events] : pantryTables(db);
    const outcome = await db.transaction('rw', tables, async () => {
      const rows = await readDeviceRows(db, { events });
      const household = rows.household_id;
      if (!household) throw new Error('This device holds no household yet');

      const stamps = new Map<ItemId, Instant[]>();
      const stamp = (id: ItemId, at: Instant) => stamps.set(id, [...(stamps.get(id) ?? []), at]);
      for (const row of rows.items) stamp(row.id, row.updated_at);
      for (const edit of rows.edits) stamp(edit.id, edit.updated_at);
      for (const c of rows.commands) if (c.kind === 'create') stamp(c.item_id, c.at);

      const { snapshot, events: history } = projectPantry(rows);
      const at = now().toISOString() as Instant;
      const ctx: Ctx = { state: snapshot, household, at, stamps, events: events ? history : [] };
      const p = plan(ctx);
      if (!p) return { handle: null, queued: 0 };

      let state = snapshot;
      let seq = rows.commands.at(-1)?.created_seq ?? 0;
      const queued: QueuedCommand[] = [];
      for (const command of p.commands.map(quantize)) {
        const result = applyCommand(state, command);
        if ('reason' in result) {
          const item = resolveItem(state.items, command.item_id) ?? state.items.get(command.item_id);
          notices.push({
            command: command.id,
            kind: command.kind,
            item_id: command.item_id,
            item_name: item?.name ?? (command.kind === 'create' ? command.item.name : null),
            reason: result.reason
          });
          continue;
        }
        state = result.state;
        queued.push({ ...command, created_seq: ++seq });
      }
      await db.commands.bulkAdd(queued);
      // A sheet for an item the commands did not leave standing, such as a refused create, could never land.
      const sheet = p.sheet && state.items.has(p.sheet.id) ? p.sheet : undefined;
      if (sheet) await db.edits.put(sheet);

      const undoable = queued.filter((c) => UNDOABLE.has(c.kind)).map((c) => ({ id: c.id, item_id: c.item_id }));
      const restore = sheet && p.restore ? p.restore : null;
      const handle = undoable.length > 0 || restore ? { commands: undoable, sheet: restore } : null;
      return { handle, queued: queued.length + (sheet ? 1 : 0) };
    });
    if (notices.length > 0) onRejection(notices);
    if (outcome.queued > 0) notify();
    return outcome;
  }

  const run = async (plan: (ctx: Ctx) => Plan | null) => (await execute(plan)).handle;

  const base = (ctx: Ctx, item_id: ItemId) => ({
    id: newId<CommandId>(),
    household_id: ctx.household,
    item_id,
    at: ctx.at
  });

  /** The live item an id stands for, following merges. */
  const live = (ctx: Ctx, id: ItemId) => resolveItem(ctx.state.items, id);

  function sheetPlan(ctx: Ctx, item: Item, patch: Partial<ItemSheet>): Pick<Plan, 'sheet' | 'restore'> {
    const before = sheetOf(item);
    const after = { ...before, ...patch };
    if (same(before, after)) return {};
    return { sheet: itemSheet(ctx, after), restore: before };
  }

  const one = (command: (ctx: Ctx) => Command | null) =>
    run((ctx) => {
      const c = command(ctx);
      return c ? { commands: [c] } : null;
    });

  function useStaple(ctx: Ctx, item: Item, waste: boolean): Plan | null {
    if (item.amount <= 0) return null;
    const bagged = [...ctx.state.bag.values()].some((b) => b.state === 'open' && live(ctx, b.item_id)?.id === item.id);
    const commands: Command[] = [{ ...base(ctx, item.id), kind: 'use', qty: item.amount, waste }];
    if (item.to_buy === 0 && !bagged) commands.push({ ...base(ctx, item.id), kind: 'want', qty: 1 });
    return { commands };
  }

  const use = (waste: boolean) => (id: ItemId, qty?: number) =>
    run((ctx) => {
      const item = live(ctx, id);
      if (item?.staple) return useStaple(ctx, item, waste);
      const step = qty ?? (item ? oneUse(item.amount, item.unit) : 1);
      const taken = item ? snapUse(step, item.amount, item.unit) : step;
      return { commands: [{ ...base(ctx, id), kind: 'use', qty: taken, waste }] };
    });

  return {
    async createItem(draft) {
      const id = newId<ItemId>();
      const { queued } = await execute((ctx) => {
        const name = draft.name.trim().replace(/\s+/g, ' ');
        const start: Partial<Stock> = {};
        if (draft.amount !== undefined) start.amount = draft.amount;
        if (draft.to_buy !== undefined) start.to_buy = draft.to_buy;
        if (draft.best_before !== undefined) start.best_before = draft.best_before;
        const item: CreateMetadata = {
          name,
          aliases: normalizeAliases(name, draft.aliases ?? []),
          tags: normalizeTags(draft.tags ?? []),
          unit: draft.unit ?? 'count',
          default_amount: draft.default_amount ?? 1,
          shelf_life_days: draft.shelf_life_days ?? null
        };
        const commands: Command[] = [{ ...base(ctx, id), kind: 'create', item, start }];
        const { season, recurrence, staple = false } = draft;
        if (!season && !recurrence && !staple) return { commands };
        if (season && !isSeason(season)) throw new RangeError(`Invalid season for ${name}`);
        if (recurrence && !isRecurrence(recurrence)) throw new RangeError(`Invalid recurring date for ${name}`);
        const sheet: ItemSheet = {
          id,
          household_id: ctx.household,
          ...item,
          season: season ? plainSeason(season) : null,
          recurrence: recurrence ? futureRecurrence(recurrence, localDateOf(ctx.at)) : null,
          staple,
          deleted_at: null
        };
        // The create lands stamped `at`; a sheet stamped the same would count as already settled and be dropped.
        return { commands, sheet: { store: 'items', ...sheet, updated_at: stampAbove(ctx.at, ctx.at) } };
      });
      return queued > 0 ? id : null;
    },

    editItem(id, edit) {
      return run((ctx) => {
        const item = live(ctx, id);
        if (!item) return null;
        const commands: Command[] = [];
        const set: { amount?: number; best_before?: LocalDate | null } = {};
        if (edit.amount !== undefined && edit.amount !== item.amount) set.amount = edit.amount;
        if (edit.best_before !== undefined && edit.best_before !== item.best_before) set.best_before = edit.best_before;
        if (Object.keys(set).length > 0) commands.push({ ...base(ctx, item.id), kind: 'set', ...set });
        if (edit.to_buy !== undefined && edit.to_buy !== item.to_buy) {
          commands.push({ ...base(ctx, item.id), kind: 'want', qty: edit.to_buy });
        }

        const patch: Partial<ItemSheet> = {};
        for (const key of META_KEYS) if (edit[key] !== undefined) Object.assign(patch, { [key]: edit[key] });
        if (patch.name !== undefined) patch.name = patch.name.trim().replace(/\s+/g, ' ');
        const name = patch.name ?? item.name;
        if (patch.aliases !== undefined || patch.name !== undefined) {
          patch.aliases = normalizeAliases(name, patch.aliases ?? item.aliases);
        }
        if (patch.tags !== undefined) patch.tags = normalizeTags(patch.tags);
        if (patch.season) patch.season = plainSeason(patch.season);
        // Left as it was, a date that has come stays due.
        if (patch.recurrence && isRecurrence(patch.recurrence))
          patch.recurrence = sameRecurrence(patch.recurrence, item.recurrence)
            ? item.recurrence
            : futureRecurrence(patch.recurrence, localDateOf(ctx.at));
        const sheet = sheetPlan(ctx, item, patch);
        if (sheet.sheet && !validSheet(sheet.sheet)) throw new RangeError(`Invalid edit for item ${id}`);
        return { commands, ...sheet };
      });
    },

    addStock: (id, qty) =>
      run((ctx) => {
        const item = live(ctx, id);
        if (!item) return null;
        if (!item.staple) return { commands: [{ ...base(ctx, item.id), kind: 'set', amount: item.amount + qty }] };
        if (item.amount > 0) return null;
        // Its old date belonged to what was used up.
        const commands: Command[] = [{ ...base(ctx, item.id), kind: 'set', amount: 1, best_before: null }];
        if (item.to_buy > 0) commands.push({ ...base(ctx, item.id), kind: 'want', qty: 0 });
        return { commands };
      }),

    useUp: use(false),

    useItems: (lines) =>
      run((ctx) => {
        const totals = new Map<ItemId, number>();
        for (const line of lines) {
          if (!Number.isFinite(line.qty) || line.qty <= 0) throw new RangeError('Enter a quantity greater than zero.');
          const item = live(ctx, line.id);
          if (!item) throw new Error('An ingredient is no longer available. Reopen the recipe and try again.');
          totals.set(item.id, (totals.get(item.id) ?? 0) + line.qty);
        }
        const commands = [...totals].flatMap(([id, total]): Command[] => {
          const item = live(ctx, id)!;
          if (item.staple) return [];
          const qty = snapUse(total, item.amount, item.unit);
          if (qty > item.amount)
            throw new RangeError(`Not enough ${item.name} at home. Adjust the quantity or skip it.`);
          return [{ ...base(ctx, id), kind: 'use', qty, waste: false }];
        });
        return { commands };
      }),

    bin: use(true),

    addToShopping: (id, qty) =>
      one((ctx) => {
        const item = live(ctx, id);
        if (!item) return { ...base(ctx, id), kind: 'want', qty: qty ?? 1 };
        const target = item.staple ? Math.max(item.to_buy, 1) : (qty ?? item.to_buy + defaultQty(item));
        return target === item.to_buy ? null : { ...base(ctx, item.id), kind: 'want', qty: target };
      }),

    tick: (id, qty) =>
      one((ctx) => {
        const item = live(ctx, id);
        const q = qty ?? (item ? (item.to_buy > 0 ? item.to_buy : defaultQty(item)) : 1);
        const from_list = Math.min(q, item?.to_buy ?? 0);
        return { ...base(ctx, item?.id ?? id), kind: 'tick', bag_id: newId<BagId>(), qty: q, from_list };
      }),

    cancelBag: (bagId) =>
      one((ctx) => {
        const entry = ctx.state.bag.get(bagId);
        return entry ? { ...base(ctx, entry.item_id), kind: 'cancel_bag', bag_id: bagId } : null;
      }),

    unpack: (lines) =>
      run((ctx) => {
        const stock = new Map<ItemId, Pick<Stock, 'amount' | 'best_before'>>();
        const commands = lines.flatMap((line): Command[] => {
          const entry = ctx.state.bag.get(line.bag_id);
          if (!entry) return [];
          const command: Command = { ...base(ctx, entry.item_id), kind: 'unpack', bag_id: line.bag_id };
          if (line.best_before) command.best_before = line.best_before;
          if (line.place !== undefined) command.place = line.place;
          const item = live(ctx, entry.item_id);
          if (!item) return [command];

          // An unpack keeps the earlier of the old and new dates, so a later date needs a `set` of its own.
          const before = stock.get(item.id) ?? item;
          const kept = before.amount === 0 ? null : before.best_before;
          const lands = line.best_before ? minDate(kept, line.best_before) : kept;
          const wanted = line.best_before === undefined ? lands : line.best_before;
          stock.set(item.id, { amount: before.amount + entry.qty, best_before: wanted });
          return wanted === lands ? [command] : [command, { ...base(ctx, item.id), kind: 'set', best_before: wanted }];
        });
        return { commands };
      }),

    dismiss: (id) => one((ctx) => ({ ...base(ctx, id), kind: 'dismiss' })),

    merge: (src, into) => one((ctx) => ({ ...base(ctx, src), kind: 'merge', into })),

    deleteItem: (id) =>
      run((ctx) => {
        const item = live(ctx, id);
        return item ? { commands: [], ...sheetPlan(ctx, item, { deleted_at: ctx.at }) } : null;
      }),

    async runRecurring() {
      const listed: string[] = [];
      const binned: string[] = [];
      const plan = (ctx: Ctx): Plan => {
        const today = localDateOf(ctx.at);
        const owner = (id: ItemId) => live(ctx, id)?.id;
        const openBag = [...ctx.state.bag.values()].filter((b) => b.state === 'open');
        const commands = [...ctx.state.items.values()].filter(isLive).flatMap((item): Command[] => {
          const { recurrence } = item;
          const date = dueDate(item, today, ctx.state.log);
          if (!recurrence || !date) return [];
          const { home, bagged } = replacement(
            { recurrence },
            date,
            ctx.events.filter((e) => owner(e.item_id) === item.id),
            openBag.filter((b) => owner(b.item_id) === item.id)
          );
          const old = roundAmount(item.amount - Math.min(item.amount, home));
          const replaced = home > 0 || bagged;
          const to_buy = item.to_buy > 0 || replaced ? item.to_buy : defaultQty(item);
          if (old > 0) binned.push(item.name);
          if (to_buy > item.to_buy) listed.push(item.name);
          const step = (kind: 'bin' | 'list') => ({ ...base(ctx, item.id), id: runId(item.id, date, kind) });
          return [
            ...(old > 0 ? [{ ...step('bin'), kind: 'use' as const, qty: old, waste: true }] : []),
            // Sent even when the amount stays the same: its receipt marks the date as handled.
            { ...step('list'), kind: 'want' as const, qty: to_buy }
          ];
        });
        return { commands };
      };
      const { handle } = await execute(plan, { events: true });
      return { listed, binned, undo: handle };
    },

    undo: (handle) =>
      run((ctx) => {
        const commands: Command[] = [...handle.commands]
          .reverse()
          .map(({ id, item_id }) => ({ ...base(ctx, item_id), kind: 'undo', target: id }));
        if (!handle.sheet) return { commands };
        const current = ctx.state.items.get(handle.sheet.id);
        if (!current) return { commands };
        return { commands, sheet: itemSheet(ctx, handle.sheet) };
      }),

    undoCommands: (ids) =>
      run((ctx) => ({
        commands: [...ids].reverse().flatMap((target): Command[] => {
          const item = undoTarget(ctx.state, target);
          return item ? [{ ...base(ctx, item), kind: 'undo', target }] : [];
        })
      }))
  };
}
