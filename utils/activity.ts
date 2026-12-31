import type { CommandKind, CommandLogRow, Item, ItemEvent, ItemId, Unit } from '~~/types/pantry';
import type { QueuedCommand } from '~~/types/sync';
import { formatAmount } from '~~/utils/pantry';

export interface ActivityEntry {
  id: string;
  at: string;
  actor: string | null;
  itemIds: ItemId[];
  names: string;
  description: string;
  detail: string;
  kind: CommandKind | ItemEvent['kind'];
  pending: boolean;
  /** Set when the change only moved the amount at home, so a run of taps can read as one. */
  home?: { before: number; after: number; unit: Unit };
}

const labels: Record<CommandKind, string> = {
  create: 'Added item',
  use: 'Used item',
  want: 'Updated shopping list',
  tick: 'Bought item',
  cancel_bag: 'Removed from bag',
  unpack: 'Unpacked',
  set: 'Adjusted stock',
  undo: 'Undid change',
  dismiss: 'Skipped suggestion',
  merge: 'Merged items'
};

/** Receipts cover every command; older/imported events fill the history before receipts existed. */
export function buildActivity(input: {
  items: ReadonlyMap<ItemId, Item>;
  events: readonly ItemEvent[];
  log: readonly CommandLogRow[];
  commands: readonly QueuedCommand[];
}): ActivityEntry[] {
  const { items, events, log, commands } = input;
  const linked = new Map(events.filter((e) => e.command_id).map((e) => [e.command_id!, e]));
  const seen = new Set<string>();
  const result: ActivityEntry[] = [];
  function add(
    id: string,
    at: string,
    actor: string | null,
    itemIds: ItemId[],
    kind: ActivityEntry['kind'],
    pending: boolean,
    event?: ItemEvent
  ) {
    const item = items.get(itemIds[0]!);
    const qty = (n: number) => formatAmount(n, item?.unit ?? 'count');
    let description = labels[kind as CommandKind] ?? 'Changed item';
    let detail = '';
    let home: ActivityEntry['home'];
    const unit = item?.unit ?? 'count';
    // A staple is at home or not; how much of it moved means nothing.
    const atHome = (n: number) => (n > 0 ? 'At home' : 'Not at home');
    if (event?.kind === 'purchase') description = item?.staple ? 'Bought' : `Bought ${qty(event.qty)}`;
    if ((event?.kind === 'consume' || event?.kind === 'waste') && item?.staple && event.after === 0) {
      description = event.kind === 'waste' ? 'Binned' : 'Used up';
    } else if (event?.kind === 'consume' || event?.kind === 'waste') {
      description = `${event.kind === 'waste' ? 'Binned' : 'Used'} ${qty(event.qty)}`;
      detail = `${qty(event.after + event.qty)} → ${qty(event.after)} at home`;
      if (event.kind === 'consume') home = { before: event.after + event.qty, after: event.after, unit };
    }
    if (event?.kind === 'correction') {
      description = kind === 'undo' || event.reverses ? 'Undid change' : 'Adjusted stock';
      const changes: string[] = [];
      if (event.before.amount !== event.after.amount)
        changes.push(
          item?.staple
            ? atHome(event.after.amount)
            : `${qty(event.before.amount)} → ${qty(event.after.amount)} at home`
        );
      if (event.before.to_buy !== event.after.to_buy)
        changes.push(
          item?.staple
            ? event.after.to_buy > 0
              ? 'On the list'
              : 'Off the list'
            : `${qty(event.before.to_buy)} → ${qty(event.after.to_buy)} to buy`
        );
      if (event.before.best_before !== event.after.best_before)
        changes.push(`Best before: ${event.after.best_before ?? 'cleared'}`);
      detail = changes.join(' · ');
      if (!item?.staple && description === 'Adjusted stock' && changes.length === 1 && event.before.amount !== event.after.amount)
        home = { before: event.before.amount, after: event.after.amount, unit };
    }
    if (event?.kind === 'dismiss') description = 'Skipped suggestion';
    result.push({
      id,
      at,
      actor,
      itemIds,
      names: itemIds.map((id) => items.get(id)?.name ?? 'Deleted item').join(' → '),
      description,
      detail,
      kind: event?.kind ?? kind,
      pending,
      home
    });
  }
  for (const row of log) {
    seen.add(row.command_id);
    add(row.command_id, row.at, row.actor, row.item_ids, row.kind, false, linked.get(row.command_id));
  }
  for (const cmd of commands) {
    if (seen.has(cmd.id)) continue;
    seen.add(cmd.id);
    add(
      cmd.id,
      cmd.at,
      null,
      cmd.kind === 'merge' ? [cmd.item_id, cmd.into] : [cmd.item_id],
      cmd.kind,
      true,
      linked.get(cmd.id)
    );
  }
  for (const event of events) {
    if (event.command_id && seen.has(event.command_id)) continue;
    add(event.id, event.occurred_at, event.actor, [event.item_id], event.kind, false, event);
  }
  return result.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));
}

/** Taps on one item this close together were one change of mind, not several. */
const RUN_GAP_MS = 5 * 60_000;

/**
 * Joins runs of taps on one item into a single entry: five taps on + read "5 → 10 at home". Takes and returns
 * entries newest first. Only an unbroken run joins, so nothing that happened in between is hidden.
 */
export function joinRuns(entries: readonly ActivityEntry[]): (ActivityEntry & { count: number })[] {
  const joined: (ActivityEntry & { count: number })[] = [];
  let oldestAt = 0;
  for (const entry of entries) {
    const at = Date.parse(entry.at);
    const last = joined[joined.length - 1];
    if (
      last?.home &&
      entry.home &&
      last.itemIds[0] === entry.itemIds[0] &&
      last.actor === entry.actor &&
      last.pending === entry.pending &&
      last.home.before === entry.home.after &&
      oldestAt - at <= RUN_GAP_MS
    ) {
      const home = { ...last.home, before: entry.home.before };
      const qty = (n: number) => formatAmount(n, home.unit);
      const used = last.kind === 'consume' && entry.kind === 'consume';
      joined[joined.length - 1] = {
        ...last,
        home,
        kind: used ? 'consume' : 'correction',
        description: used ? `Used ${qty(home.before - home.after)}` : 'Adjusted stock',
        detail: `${qty(home.before)} → ${qty(home.after)} at home`,
        count: last.count + 1
      };
    } else {
      joined.push({ ...entry, count: 1 });
    }
    oldestAt = at;
  }
  return joined;
}
