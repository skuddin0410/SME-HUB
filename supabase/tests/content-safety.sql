-- Content safety (migration 0104): word rules, strikes, suspension, undo. Run by run-content-safety.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
grant usage on schema t to anon, authenticated;
create function t.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.lvl(txt text) returns text language sql as $$ select coalesce(cs_check(txt) ->> 'level', 'clean') $$;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000b1', 'bob@x.ca', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000d1', 'dan@x.ca', now() - interval '60 days');
update profiles set created_at = now() - interval '60 days' where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1');
update profiles set full_name = 'Ann Member' where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set full_name = 'Bob Member' where id = '00000000-0000-0000-0000-0000000000b1';
update profiles set role = 'admin', full_name = 'Dan Team' where id = '00000000-0000-0000-0000-0000000000d1';
update cs_rules set grace_secs = 0 where id = 1;   -- every violation counts in the test (the live default is 2 minutes)

create function t.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', u)::text, false);
  perform set_config('request.jwt.claim.sub', u, false);
end $$;
create function t.as_inside() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

-- 1. the word rules
select t.expect('plain business text is fine', t.lvl('Looking for a bookkeeper in Toronto who knows HST and payroll.') = 'clean');
select t.expect('swearing is a strike', t.lvl('This is fucking ridiculous') = 'strike');
select t.expect('starred-out swearing is a strike (f*ck, f**k, sh!t)', t.lvl('what the f*ck') = 'strike' and t.lvl('f**k this') = 'strike' and t.lvl('total sh!t') = 'strike');
select t.expect('spaced-out swearing is a strike (f u c k, f.u.c.k)', t.lvl('f u c k you') = 'strike' and t.lvl('f.u.c.k off') = 'strike');
select t.expect('stretched and number-swapped swearing is a strike (fuuuuck, $hit, b1tch)', t.lvl('fuuuuuck') = 'strike' and t.lvl('$hit happens') = 'strike' and t.lvl('you b1tch') = 'strike');
select t.expect('look-alike letters are caught (Cyrillic а in fuсk)', t.lvl('fuсk') = 'strike');
select t.expect('insults aimed at someone are a strike', t.lvl('you are such an idiot') = 'strike' and t.lvl('ur a loser') = 'strike' and t.lvl('@SaraH is a total clown') = 'strike');
select t.expect('the same words not aimed at anyone are fine', t.lvl('Don''t be an idiot like I was: file your HST early.') = 'clean' and t.lvl('Our clown show for kids parties') = 'clean');
select t.expect('words with innocent uses are held for review, no strike ("sex")', t.lvl('Join our session on sex education in the workplace') = 'review');
select t.expect('place names are never caught (Essex, Middlesex, Scunthorpe)', t.lvl('We deliver across Essex and Middlesex counties') = 'clean' and t.lvl('Scunthorpe office') = 'clean');
select t.expect('whole words only: "class", "assess", "cocktail", "Dickson", "therapist" are fine', t.lvl('A class to assess your cocktail menu with Mr Dickson, a therapist') = 'clean');
select t.expect('threats are a strike', t.lvl('kill yourself') = 'strike' and t.lvl('kys') = 'strike');

-- 2. a member's first abusive post: not saved, warning 1
select t.as_user('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select 'saved: ' || t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000a1', 'You are all fucking useless')$$);
select t.expect('an abusive post is not saved', not exists (select 1 from posts where body like 'You are all%'));
select t.expect('the member sees warning 1 (cs_my_warning)', (cs_my_warning() ->> 'outcome') = 'warning' and (cs_my_warning() ->> 'strike_no')::int = 1);
select t.expect('the screen can tell it was stopped (cs_just_blocked)', cs_just_blocked());
select 'saved: ' || t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000a1', 'Happy to help anyone with HST questions this week.')$$);
select t.expect('a clean post still saves', exists (select 1 from posts where body like 'Happy to help%'));
select cs_seen((cs_my_warning() ->> 'id')::bigint);
select t.expect('closing the window marks it seen', cs_my_warning() is null);

-- 3. second time, in a comment: final warning
select 'saved: ' || t.err($$insert into comments (post_id, author_id, body) values ((select id from posts where body like 'Happy to help%'), '00000000-0000-0000-0000-0000000000a1', 'shut it, you moron')$$);
select t.expect('an abusive comment is not saved', not exists (select 1 from comments where body like 'shut it%'));
select t.expect('the member sees the final warning', (cs_my_warning() ->> 'outcome') = 'final');

-- 4. third time, in a private message: suspended
select 'saved: ' || t.err($$insert into messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'send nudes')$$);
select t.expect('an abusive message is not sent', not exists (select 1 from messages where body = 'send nudes'));
reset role; select t.as_inside();
select t.expect('the third strike suspends the account', (select status from profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'suspended');
select t.expect('each strike queued a warning email', (select count(*) from cs_jobs where kind = 'notify') = 3);

-- 5. a suspended member is hidden: their posts disappear for everyone else
select t.as_user('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.expect('other members no longer see the suspended member''s posts', not exists (select 1 from posts where author_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('a member cannot read someone else''s warnings', not exists (select 1 from cs_violations where user_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('a member cannot undo a strike', t.err($$select cs_reverse((select max(id) from cs_violations), 'please')$$) like '%Only the SMB Circle team%');
select t.expect('a member cannot read the word lists', not exists (select 1 from cs_rules));
select t.expect('a member cannot record a strike against someone', t.err($$select cs_record('00000000-0000-0000-0000-0000000000a1', 'post', 'words', 'x', 'x')$$) like '%permission denied%');

-- 6. the team undoes one strike: the account comes back
reset role; select t.as_user('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select cs_reverse((select max(id) from cs_violations where user_id = '00000000-0000-0000-0000-0000000000a1'), 'Quoting a message they received');
select t.expect('undoing a strike restores a suspended account', (select status from profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'active');
select 'saved: ' || t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000d1', 'what a load of bullshit')$$);
select t.expect('the Hub team is checked like everyone else', not exists (select 1 from posts where body like 'what a load%') and cs_strikes('00000000-0000-0000-0000-0000000000d1') = 1);

-- 7. system writes are not checked (the server key, an approved held item)
reset role; select t.as_inside();
select 'saved: ' || t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000b1', 'Quoted in a report: fuck')$$);
select t.expect('a system write is not checked', exists (select 1 from posts where body like 'Quoted in a report%') and (select count(*) from cs_violations where user_id = '00000000-0000-0000-0000-0000000000b1') = 0);
select t.as_user('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000b1', 'Our sex education workshop is on Friday')$$);
reset role; select t.as_inside();
select t.expect('a word with innocent uses holds the post for the team, with no strike', exists (select 1 from held_items where author_id = '00000000-0000-0000-0000-0000000000b1' and reasons[1] like 'Possibly offensive%')
  and (select count(*) from cs_violations where user_id = '00000000-0000-0000-0000-0000000000b1') = 0);

-- 8. a story: saved by story_create, so it is marked removed (never shown) instead
-- (story_create runs as the database, signed in as the member: played here the same way)
select t.as_user('00000000-0000-0000-0000-0000000000b1');
select 'saved: ' || t.err($$insert into stories (author_id, caption) values ('00000000-0000-0000-0000-0000000000b1', 'fuck you all')$$);
reset role; select t.as_inside();
select t.expect('an abusive story caption is never shown (removed) and counts a strike', (select status from stories where caption = 'fuck you all') = 'removed' and cs_strikes('00000000-0000-0000-0000-0000000000b1') = 1);

-- 9. demeaning and sexual remarks, and rude-sometimes phrases
select t.expect('demeaning remarks are a strike', t.lvl('go back to your country') = 'strike' and t.lvl('nobody likes you') = 'strike' and t.lvl('suck my ****') = 'strike');
select t.expect('sexual remarks are a strike', t.lvl('send pics tonight') = 'strike' and t.lvl('bend over') = 'strike');
select t.expect('rude-sometimes phrases are held for the team', t.lvl('oh shut up, that''s brilliant') = 'review' and t.lvl('who asked') = 'review');
select t.expect('everyday business phrases are fine', t.lvl('Shut down your old POS system? Back up your sales data first.') = 'clean'
  and t.lvl('Thank you for your kind words! Show me your menu and we will kill it at the trade show.') = 'clean'
  and t.lvl('We are a tool and die shop offering single-use packaging and gorgeous cakes') = 'clean'
  and t.lvl('Track your fat intake, wear your ugly sweater, and if you are a dog lover, graduated summa cum laude') = 'clean');

-- 10. the team removes something held as possibly offensive: that counts as a strike
select t.as_user('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select held_decide((select id from held_items where author_id = '00000000-0000-0000-0000-0000000000b1' and reasons[1] like 'Possibly offensive%' limit 1), 'remove', '');
reset role; select t.as_inside();
select t.expect('removing a held "possibly offensive" item gives a strike', cs_strikes('00000000-0000-0000-0000-0000000000b1') = 2
  and exists (select 1 from cs_violations where user_id = '00000000-0000-0000-0000-0000000000b1' and source = 'team'));
select t.expect('no outside work is queued: only warning emails', not exists (select 1 from cs_jobs where kind <> 'notify'));
