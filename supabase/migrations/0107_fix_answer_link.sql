-- Fix for 0106. posts.answer_id pointed at comments with a foreign key, which gave the database two links between
-- posts and comments. Every page that counts a post's comments (posts with comments(count)) then failed with
-- "more than one relationship" (PGRST201): the visitor home page and other post lists showed "That did not work".
-- The link is now checked by triggers instead, so there is again only one relationship (comments.post_id).
-- Safe to run more than once.

alter table posts drop constraint if exists posts_answer_id_fkey;

-- an accepted answer that is deleted stops being the accepted answer
create or replace function comments_clear_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update posts set answer_id = null where answer_id = old.id;
  return null;
end $$;
revoke execute on function comments_clear_answer() from public, anon, authenticated;
drop trigger if exists comments_clear_answer on comments;
create trigger comments_clear_answer after delete on comments for each row execute function comments_clear_answer();

-- the API forgets the old link at once
notify pgrst, 'reload schema';
