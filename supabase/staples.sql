-- Staples. Apply after recurring.sql, and again whenever seasons.sql or recurring.sql is applied again: all
-- three define private.bring_items, and this version is the one that knows the staple column. Safe to run again.
--
-- A staple is an item nobody counts: any amount above zero means it is at home. The flag is LWW metadata like a
-- season, written by the client's items sheet, and the commands do not look at it. Merging keeps the target's flag.
begin;

alter table public.items_v2 add column if not exists staple boolean not null default false;

grant insert (staple), update (staple) on public.items_v2 to authenticated;

create or replace function private.bring_items(p_source uuid, p_target uuid, p_salt text, p_mover uuid)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_plan   jsonb;
  v_step   jsonb;
  v_src    public.items_v2;
  v_match  uuid;
  v_map    jsonb := '{}';
  v_bag    public.bag_entries;
  v_event  uuid;
  v_merged integer := 0;
  v_copied integer := 0;
  v_bags   integer := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object('src', s.id, 'matches', (
           select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'unit', t.unit)), '[]')
             from public.items_v2 t
            where t.household_id = p_target and t.deleted_at is null and t.merged_into is null
              and private.item_names(t.name, t.aliases) && private.item_names(s.name, s.aliases)))
         order by s.id), '[]')
    into v_plan
    from public.items_v2 s
   where s.household_id = p_source and s.deleted_at is null and s.merged_into is null;

  for v_step in select value from jsonb_array_elements(v_plan) loop
    select * into v_src from public.items_v2 where id = (v_step ->> 'src')::uuid;
    if jsonb_array_length(v_step -> 'matches') = 1 and v_step #>> '{matches,0,unit}' = v_src.unit then
      v_match := (v_step #>> '{matches,0,id}')::uuid;
      perform private.absorb_item(v_match, v_src);
      v_merged := v_merged + 1;
    else
      v_match := private.uuid_for('move:' || p_salt || ':' || v_src.id);
      insert into public.items_v2 (id, household_id, name, aliases, tags, unit, default_amount,
                                shelf_life_days, season, recurrence, staple, amount, to_buy,
                                best_before, updated_at)
      values (v_match, p_target, v_src.name, v_src.aliases, v_src.tags, v_src.unit,
              v_src.default_amount, v_src.shelf_life_days, v_src.season,
              private.future_recurrence(v_src.recurrence), v_src.staple, v_src.amount, v_src.to_buy,
              v_src.best_before, v_src.updated_at);
      v_copied := v_copied + 1;
    end if;
    v_map := v_map || jsonb_build_object(v_src.id::text, v_match);
  end loop;

  for v_bag in
    select b.* from public.bag_entries b
      join public.command_log l on l.command_id = b.opened_by
     where b.household_id = p_source and b.state = 'open' and l.actor = p_mover
       and v_map ? private.resolve_id(b.item_id)::text
     order by b.id
  loop
    v_match := (v_map ->> private.resolve_id(v_bag.item_id)::text)::uuid;
    v_event := private.uuid_for('move-event:' || p_salt || ':' || v_bag.purchase_event);
    insert into public.item_events (id, household_id, item_id, kind, qty, occurred_at, actor, origin)
    values (v_event, p_target, v_match, 'purchase', v_bag.qty, v_bag.bought_at, p_mover, 'import');
    insert into public.bag_entries (id, household_id, item_id, qty, from_list, state, bought_at,
                                    purchase_event)
    values (private.uuid_for('move-bag:' || p_salt || ':' || v_bag.id), p_target, v_match,
            v_bag.qty, v_bag.from_list, 'open', v_bag.bought_at, v_event);
    v_bags := v_bags + 1;
  end loop;

  return jsonb_build_object('merged', v_merged, 'copied', v_copied, 'bag', v_bags);
end;
$$;

commit;
