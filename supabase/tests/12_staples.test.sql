\o /dev/null

-- 11_recurring applies recurring.sql again, which brings back its own bring_items.
\i /repo/supabase/staples.sql

select test.user('st-ann') as ann, test.user('st-ben') as ben \gset
select test.household(:'ann', 'Staple Ann') as ha \gset
select test.household(:'ben', 'Staple Ben') as hb \gset
select test.item(:'ann', :'ha', 'Garlic', 1) as garlic \gset
select test.item(:'ann', :'ha', 'Milk', 1) as milk \gset

begin;
select test.act_as(:'ann');
insert into public.items_v2 (id, household_id, name, staple, recurrence, updated_at)
values (:'garlic', :'ha', 'Garlic', true, '{"start": "2026-01-31", "every": 1, "unit": "month"}', now() + interval '1 second')
on conflict (id) do update set staple = excluded.staple, recurrence = excluded.recurrence, updated_at = excluded.updated_at;
commit;
select test.eq((select staple from public.items_v2 where id = :'garlic'), true, 'a member''s items sheet upsert marks a staple');
select test.eq((select staple from public.items_v2 where id = :'milk'), false, 'other items are no staples');

select test.share(:'hb', :'ben', 'st-ben-token');
select public.move_household(test.id('st-ann-joinst-ben'), :'ann', 'join', '{"token": "st-ben-token", "bring": true}') as joined \gset
select private.uuid_for('move:' || test.id('st-ann-joinst-ben') || ':' || :'garlic') as copied \gset
select test.eq((select staple and (recurrence ->> 'start')::date > current_date from public.items_v2 where id = :'copied'), true,
               'an item copied to another household stays a staple and keeps its recurrence');
