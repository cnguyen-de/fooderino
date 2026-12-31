import type { Season } from './season';

declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type ItemId = Brand<string, 'ItemId'>;
export type HouseholdId = Brand<string, 'HouseholdId'>;
export type BagId = Brand<string, 'BagId'>;
export type CommandId = Brand<string, 'CommandId'>;
export type EventId = Brand<string, 'EventId'>;
/** A calendar day, `YYYY-MM-DD`, with no time zone. */
export type LocalDate = Brand<string, 'LocalDate'>;
/** A point in time, ISO-8601 in UTC. */
export type Instant = Brand<string, 'Instant'>;

export type TagKind = 'place' | 'store' | 'other';
export interface Tag {
  kind: TagKind;
  name: string;
}
export type Unit = 'count' | 'gram';

export type RecurrenceUnit = 'day' | 'week' | 'month';
/** When an item is replaced: on `start`, and every `every` units after it. */
export interface Recurrence {
  start: LocalDate;
  every: number;
  unit: RecurrenceUnit;
}

/** Record-level LWW fields, pushed by the client. */
export interface ItemMetadata {
  name: string;
  aliases: string[];
  tags: Tag[];
  unit: Unit;
  default_amount: number;
  shelf_life_days: number | null;
  /** Null when the item has no season: year-round, or not known. */
  season: Season | null;
  /** On each date the old stock is thrown out and the item goes on the shopping list. Null for other items. */
  recurrence: Recurrence | null;
  /**
   * Something always needed but never counted, such as garlic: any `amount` above zero means it is at home.
   * Using it takes all of it and puts it on the shopping list.
   */
  staple: boolean;
}

/** A `create` command's metadata. The rest follows as an items sheet, so the server's create does not need it. */
export type CreateMetadata = Omit<ItemMetadata, 'season' | 'recurrence' | 'staple'>;

/** Server-owned counters. Only commands change them. */
export interface Stock {
  amount: number;
  to_buy: number;
  best_before: LocalDate | null;
}

/** A live item as the UI reads it. */
export interface PantryItem extends ItemMetadata, Stock {
  id: ItemId;
}

export interface Item extends PantryItem {
  household_id: HouseholdId;
  merged_into: ItemId | null;
  deleted_at: Instant | null;
}

export interface ItemRow extends Item {
  updated_at: Instant;
  seq: number;
}

export const SERVER_OWNED_ITEM_FIELDS = [
  'amount',
  'to_buy',
  'best_before',
  'merged_into'
] as const satisfies readonly (keyof Item)[];

export type ServerOwnedItemField = (typeof SERVER_OWNED_ITEM_FIELDS)[number];

/** The last-write-wins half of an item: everything a metadata push may write. */
export type ItemSheet = Omit<Item, ServerOwnedItemField>;

interface BagEntryBase {
  id: BagId;
  household_id: HouseholdId;
  item_id: ItemId;
  qty: number;
  /** The part of `qty` that was taken off `to_buy`, given back on cancel. */
  from_list: number;
  bought_at: Instant;
  /** The purchase event a cancel reverses. */
  purchase_event: EventId;
}

export type BagEntry = BagEntryBase &
  ({ state: 'open'; closed_by_command: null } | { state: 'unpacked' | 'cancelled'; closed_by_command: CommandId });

export type BagEntryRow = BagEntry & { seq: number };

export type EventOrigin = 'live' | 'backfill' | 'import';

interface EventBase {
  id: EventId;
  household_id: HouseholdId;
  item_id: ItemId;
  /** Null for backfilled and imported events, which no command produced. */
  command_id: CommandId | null;
  occurred_at: Instant;
  actor: string | null;
  origin: EventOrigin;
}

export type ItemEvent = EventBase &
  (
    | { kind: 'purchase'; qty: number }
    | { kind: 'consume' | 'waste'; qty: number; after: number }
    | { kind: 'correction'; before: Stock; after: Stock; reverses: EventId | null }
    | { kind: 'dismiss' }
  );

export type ItemEventRow = ItemEvent & { seq: number };

export interface HouseholdRow {
  id: HouseholdId;
  legacy_id: number | null;
  name: string;
  seq: number;
  updated_at: Instant;
  deleted_at: Instant | null;
}

export interface MemberRow {
  id: string;
  household_id: HouseholdId;
  user_id: string | null;
  email: string;
  name: string | null;
  avatar: string | null;
  role: 'admin' | 'member';
  seq: number;
  updated_at: Instant;
  deleted_at: Instant | null;
}

interface CommandBase {
  /** Minted once per gesture and reused on retry. */
  id: CommandId;
  household_id: HouseholdId;
  item_id: ItemId;
  /** Client gesture time. */
  at: Instant;
}

export type Command = CommandBase &
  (
    | { kind: 'create'; item: CreateMetadata; start: Partial<Stock> }
    | { kind: 'use'; qty: number; waste: boolean }
    /** `qty` is the absolute target for `to_buy`. */
    | { kind: 'want'; qty: number }
    | { kind: 'tick'; bag_id: BagId; qty: number; from_list: number }
    | { kind: 'cancel_bag'; bag_id: BagId }
    | { kind: 'unpack'; bag_id: BagId; best_before?: LocalDate; place?: string }
    /** Absolute values. An absent field is untouched; `best_before: null` clears it. */
    | { kind: 'set'; amount?: number; best_before?: LocalDate | null }
    | { kind: 'undo'; target: CommandId }
    | { kind: 'dismiss' }
    | { kind: 'merge'; into: ItemId }
  );

export type CommandKind = Command['kind'];

export type RejectionReason =
  | 'insufficient_stock'
  | 'bag_closed'
  | 'cannot_undo'
  | 'not_found'
  | 'invalid'
  /** Server only: the actor is not a member of the command's household. */
  | 'not_member'
  /** Server only: the command had no usable id. */
  | 'malformed';

export interface Rejection {
  command: CommandId;
  reason: RejectionReason;
}

/** A `command_log` row: the receipt of an accepted command, and the inverse its undo applies. */
export interface CommandLogRow {
  command_id: CommandId;
  household_id: HouseholdId;
  kind: CommandKind;
  actor: string;
  item_ids: ItemId[];
  at: Instant;
  inverse: Inverse | null;
  undone_by: CommandId | null;
  seq: number;
}

/** What an accepted command recorded so that `undo` can apply its exact inverse. */
export type Inverse =
  | { kind: 'restock'; item_id: ItemId; qty: number; reverses: EventId }
  | { kind: 'restore_to_buy'; item_id: ItemId; to_buy: number }
  | {
      kind: 'restore_stock';
      item_id: ItemId;
      before: Partial<Pick<Stock, 'amount' | 'best_before'>>;
      reverses: EventId;
    }
  | { kind: 'cancel_bag'; bag_id: BagId }
  | { kind: 'repack'; bag_id: BagId; best_before: LocalDate | null };

export interface Snapshot {
  items: ReadonlyMap<ItemId, Item>;
  bag: ReadonlyMap<BagId, BagEntry>;
  /** Accepted commands. A null inverse means the command cannot be undone, or already was. */
  log: ReadonlyMap<CommandId, Inverse | null>;
}

export interface UseSoonEntry {
  item: PantryItem;
  best_before: LocalDate;
  /** Negative when overdue. */
  days_left: number;
}

export interface BuyEntry {
  item: PantryItem;
  qty: number;
  /** Days until a recurring item's date; absent when purchase history suggests the item. */
  days_left?: number;
}

/** A place group on Home or a store group on Shopping. `name: null` is the Unsorted group. */
export interface ItemGroup {
  name: string | null;
  items: PantryItem[];
}

export interface BagLine {
  id: BagId;
  item: PantryItem;
  qty: number;
  from_list: number;
  bought_at: Instant;
}

export interface PantryView {
  /** Every live item, by name. */
  items: PantryItem[];
  home: { useSoon: UseSoonEntry[]; mostUsed: PantryItem[]; byPlace: ItemGroup[] };
  shopping: { byStore: ItemGroup[]; probablyNeed: BuyEntry[]; ranOut: PantryItem[]; bag: BagLine[] };
  /** Recurring items whose date has come and that no phone has handled yet. */
  due: PantryItem[];
  byId(id: ItemId): PantryItem | undefined;
  history(id: ItemId): ItemEvent[];
}
