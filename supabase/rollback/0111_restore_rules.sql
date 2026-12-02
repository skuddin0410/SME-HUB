-- Only if migration 0111 (speed phase 1) must be undone. Puts every row-level security rule back to the exact
-- wording it had before 0111 (saved by 0111 in private.policy_backup_0111), brings back the second connections
-- index, and leaves the new foreign-key indexes (they only speed things up). Safe to run more than once.
do $$
declare b record; n int := 0;
begin
  for b in select * from private.policy_backup_0111 loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = b.tbl and policyname = b.pol) then continue; end if;
    if b.qual is not null and b.chk is not null then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', b.pol, b.tbl, b.qual, b.chk);
    elsif b.qual is not null then
      execute format('alter policy %I on public.%I using (%s)', b.pol, b.tbl, b.qual);
    elsif b.chk is not null then
      execute format('alter policy %I on public.%I with check (%s)', b.pol, b.tbl, b.chk);
    end if;
    n := n + 1;
  end loop;
  raise notice 'restored % rules', n;
end $$;
create unique index if not exists connections_pair on public.connections (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
notify pgrst, 'reload schema';
