# Fooderino

A local-first grocery list and recipe app built on Nuxt (`ssr: false`), Dexie and Supabase.

## How data flows

- **The device holds one household.** Dexie keeps the confirmed server state of the user's
  household plus two outboxes: `commands` (state changes such as "used one", "ticked",
  "unpacked") and `edits` (whole sheets: item metadata, recipes, cooked dishes and meal ingredients). `usePantry()`
  replays the outbox over the confirmed state in memory, so every tap shows at once, offline included.
- **Commands are applied by the server, in order.** `utils/sync-engine.ts` drains the outbox
  through the `apply_commands` RPC, 50 at a time. Each command id is minted once, so a retry
  is a no-op. A command the server refuses (say, two people used the last milk) is dropped and
  shown as a toast; it never blocks the queue.
- **Pulls follow the server's `seq`.** Every household write takes the next position on a
  per-household clock, so each table pulls exactly `seq > cursor`. Realtime only nudges a pull.
- **Sheets are last-write-wins.** Item metadata, recipes and cooked dishes are pushed whole, one
  store at a time in `utils/sync-registry.ts` order, so a dish never reaches the server ahead of
  its recipe. The server drops a sheet older than the row it holds.
- **Households are joined by QR code.** `POST /api/household/share` mints a 24-hour token, and
  `/join?t=…` redeems it through `POST /api/household/join`, optionally bringing your items.
  Create, pick and leave live beside it under `server/api/household/`.
- **Settings → Data** exports the household's items and recipes to JSON (meals stay out), imports
  an export additively (v1 and v2 files included), and can clear local data and re-download it.
  An imported recipe gets a new id and is skipped when a recipe of that name exists.
- **Activity** (`/logs`, also linked from each item's editor) shows household changes,
  including pending offline actions. Search by item, member or action, or view one item's history.
- **What’s new** (`/changelog`) lists changes by day. Add new ones to `utils/changelog.ts`, in words for
  the people using the app.
- **Recipes and meals belong to the household.** Every member sees and edits the same recipes.
  An ingredient is either picked from the items, and follows that item through renames and merges,
  or typed as a free name. A cooked dish records its date and the `use` commands that deducted its
  ingredients. An ingredient can also join a meal without a recipe, such as half a pack of tofu, or
  salt with no amount, which deducts nothing. Changing household removes the old household's recipes and meals from the device.
- **Items have alternate names.** Add them under **More → Other names** in the item sheet;
  search matches every name, ignoring case and any accents you leave out, and lists items at home first,
  or in Shopping those that ran out. Places and stores can be picked from
  existing tags or entered in the same field. New items use count units, including data imports;
  a default amount of zero is valid.
- **Recurring items are replaced on a date.** Set one under **Recurring** in the item sheet, such as every month from
  1 February. On each date the stock at home is thrown out and the item goes on the shopping list; up to a week before,
  it shows under **Probably need**. What was bought or added at home in that time counts as the replacement, so it stays
  and is not listed again. The phones do this themselves while the app is open, after a sync (`useRecurring`), with
  command ids derived from the item and the date, so each date is handled once per household. Dates missed while nobody
  opened the app are handled once, not once each. An imported or copied item starts at its next date.
- **Staples are not counted.** Garlic and ginger are at home or not: turn on **Staple** in the item sheet and the item
  gets a check mark instead of an amount. Marking it used up puts it on the shopping list, unless it is there or in the
  bag already; marking it at home takes it off. Any amount above zero means at home, so the server's commands need no
  change (`useStaple` in `utils/pantry-ops.ts`). Cooking never takes a staple, and it is not suggested from purchase history.
- **The tabs are one page.** `/home`, `/shop`, `/cook`, `/cook/recipes` and `/cook/history` are one route record
  (`pages/home.vue`), so Home, Shopping and Cook stay loaded and a switch only changes which one is
  visible. A CSS view transition slides between them (`useTabSlide`, styled in `tailwind.css`); a sideways swipe holds
  that transition paused and moves it with the finger. Never do work inside the switch: the screen stands still until
  its update is done. Swiping is off in recipe pages and editors, on inputs, and at the screen's edges, where phones
  have their own back gesture.
- **Unpacking sets the best-before.** Each item in the bag shows the date it will get: its shelf life from
  today, or the date of what is still at home. Changing it replaces the date of any older stock, since an
  item holds one date. The server's `unpack` keeps the earlier date, so a later one follows as a `set`.
- **Sync belongs to the session.** Signing out or switching accounts closes the engine before local data
  is wiped: running work stops before its next request or write, and unanswered changes stay queued. Page navigation reuses local data and the existing Realtime
  subscription. Realtime notifications arriving together trigger one refresh.

The design lives in `docs/superpowers/specs/2026-11-16-household-redesign-design.md`.

## Setup

```bash
pnpm install
```

Create `.env` with:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_KEY` | Project URL and anon key |
| `SUPABASE_SERVICE_KEY` | Service-role key. The household routes use it to call `move_household`, the only writer of memberships. **Never commit it.** |
| `BASE_URL` | Public origin, used to build share links (defaults to `http://localhost:3000`) |

Apply `supabase/schema-v2.sql`, then `supabase/cook.sql`, then `supabase/seasons.sql`, then
`supabase/meal-ingredients.sql`, then `supabase/whole-meal.sql`, then `supabase/recurring.sql`, then
`supabase/staples.sql`, to the database before the first run. An existing database gets `supabase/seasons.sql` before this client deploys, since the client
pushes the `season` column with every item sheet. It also gets `supabase/meal-ingredients.sql` before
this client deploys, since the client pulls the `meal_ingredients` table on every sync and a missing
table fails the pull. It also gets `supabase/whole-meal.sql` before this client deploys, since the
client pushes the `whole_meal` column with every recipe sheet and the server refuses a sheet with a
column it does not have. It also gets `supabase/recurring.sql` before this client deploys, since the
client pushes the `recurrence` column with every item sheet, and `supabase/staples.sql` for the same
reason with the `staple` column. These five files are safe to run again. After any run of
`supabase/seasons.sql` or `supabase/recurring.sql`, run the ones after it in that order, ending with
`supabase/staples.sql`: each defines the household move again, and an older one drops the newer columns.
Migrating an existing database also needs `supabase/backfill-v2.sql`, then `supabase/verify-v2.sql`
to check it. A database that predates recipes in households gets `supabase/cook.sql` before this
client deploys: it moves each user's saved recipes to their household.

## Scripts

```bash
pnpm dev        # dev server on http://localhost:3000
pnpm test       # unit tests (Vitest + fake-indexeddb)
pnpm test:e2e   # two devices against a local Supabase in Docker; never touches .env's project
pnpm build      # production build
pnpm preview    # preview the production build
```
