\o /dev/null

-- 08_seasons applies seasons.sql again, which brings back its own bring_items.
\i /repo/supabase/recurring.sql

select test.user('r-ann') as ann, test.user('r-ben') as ben \gset
select test.household(:'ann', 'Recurring Ann') as ha \gset
select test.household(:'ben', 'Recurring Ben') as hb \gset
select test.item(:'ann', :'ha', 'Contact lenses', 1) as lens \gset
select test.item(:'ann', :'ha', 'Salt', 1) as salt \gset

begin;
select test.act_as(:'ann');
insert into public.items_v2 (id, household_id, name, recurrence, updated_at)
values (:'lens', :'ha', 'Contact lenses', '{"start": "2026-01-31", "every": 1, "unit": "month"}', now() + interval '1 second')
on conflict (id) do update set recurrence = excluded.recurrence, updated_at = excluded.updated_at;
select test.throws(format('update public.items_v2 set recurrence = %L where id = %L', r, :'salt'), '23514', 'recurrence ' || r || ' is refused')
  from unnest(array['{"start": "2026-02-30", "every": 1, "unit": "month"}', '{"start": "soon", "every": 1, "unit": "month"}',
                    '{"start": "2026-02-01", "every": 0, "unit": "month"}', '{"start": "2026-02-01", "every": 1.5, "unit": "week"}',
                    '{"start": "2026-02-01", "every": 366, "unit": "day"}', '{"start": "2026-02-01", "every": 1, "unit": "year"}',
                    '{"start": "2026-02-01", "every": 1}', '{"start": "2026-02-01", "every": "1", "unit": "day"}',
                    '[1]', '"monthly"']) r;
commit;
select test.eq((select recurrence ->> 'start' from public.items_v2 where id = :'lens'), '2026-01-31',
               'a member''s items sheet upsert sets a recurrence');

select test.eq(private.future_recurrence(null), null::jsonb, 'no recurrence stays none');
select test.eq(private.future_recurrence(jsonb_build_object('start', to_char(current_date + 3, 'YYYY-MM-DD'), 'every', 2, 'unit', 'week')) ->> 'start',
               to_char(current_date + 3, 'YYYY-MM-DD'), 'a date still ahead stays');
select test.eq(private.future_recurrence(jsonb_build_object('start', to_char(current_date - 14, 'YYYY-MM-DD'), 'every', 2, 'unit', 'week')) ->> 'start',
               to_char(current_date + 14, 'YYYY-MM-DD'), 'a date that is today moves on to the next one');

select test.share(:'hb', :'ben', 'r-ben-token');
select public.move_household(test.id('r-ann-joins-ben'), :'ann', 'join', '{"token": "r-ben-token", "bring": true}') as joined \gset
select private.uuid_for('move:' || test.id('r-ann-joins-ben') || ':' || :'lens') as copied \gset
select test.eq((select (recurrence ->> 'start')::date > current_date and recurrence ->> 'every' = '1' and recurrence ->> 'unit' = 'month'
                  from public.items_v2 where id = :'copied'), true,
               'an item copied to another household recurs from its next date');
