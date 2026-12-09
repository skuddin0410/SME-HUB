-- CMS Phase 5b (Dec 9, SK): courses run in the CMS.
--   * the team can put a course's instructors in order (the first is shown as the lead)
--   * cms_course_enrolments: who is enrolled, with email, progress and quiz passes (team only)
-- Everything else (sections, lessons, quizzes, files, publishing) uses the course rules that already exist.
-- Safe to run more than once.

drop policy if exists "team orders instructors" on course_instructors;
create policy "team orders instructors" on course_instructors for update to authenticated using (is_staff()) with check (is_staff());
grant update on course_instructors to authenticated;

create or replace function public.cms_course_enrolments(p_course uuid)
returns table (member_id uuid, full_name text, email text, headline text, enrolled_at timestamptz, completed_at timestamptz,
               last_opened_at timestamptz, last_lesson_n int, done int, quizzes_passed int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only the SMB Circle team can do this.' using errcode = '42501';
  end if;
  return query
    with o as (select * from course_lesson_order(p_course))
    select e.member_id, coalesce(p.full_name, ''), coalesce(u.email, '')::text, coalesce(p.headline, ''),
           e.enrolled_at, e.completed_at, e.last_opened_at,
           (select o.n from o where o.lesson_id = e.last_lesson_id),
           (select count(*)::int from o where course_lesson_done(e.member_id, o.lesson_id)),
           (select count(distinct qa.lesson_id)::int from quiz_attempts qa where qa.member_id = e.member_id and qa.course_id = p_course and qa.passed)
    from enrolments e
    left join profiles p on p.id = e.member_id
    left join auth.users u on u.id = e.member_id
    where e.course_id = p_course
    order by e.enrolled_at desc
    limit 5000;
end $$;
revoke execute on function public.cms_course_enrolments(uuid) from public, anon;
grant execute on function public.cms_course_enrolments(uuid) to authenticated;
