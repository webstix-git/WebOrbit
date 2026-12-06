-- Module: tasks. Work board: the status drives the timer (user decision 2026-12-06).
--  * Starting my timer on a task puts it In progress; my other running task goes On hold.
--  * Moving a task out of In progress (On hold / Not started) stops my timer on it; Completed stops everyone's.
-- Plan board: move a day's plan to another day.

create or replace function app.timer_start(p_task uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_id uuid;
begin
  if auth.uid() is null or not app.is_staff() or not app.task_visible(p_task, 'view') then
    raise exception 'you cannot log time on this task' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.tasks where id = p_task and status = 'completed') then
    raise exception 'reopen the task before starting its timer' using errcode = 'check_violation';
  end if;
  -- Already running here: nothing to do.
  select id into v_id from public.task_time_entries where profile_id = auth.uid() and ended_at is null and task_id = p_task;
  if v_id is not null then return v_id; end if;

  for r in select id, task_id from public.task_time_entries where profile_id = auth.uid() and ended_at is null loop
    perform app.timer_close(r.id, now(), false);
    -- The other task goes On hold unless someone else is still timing it.
    update public.tasks t set status = 'on_hold'
     where t.id = r.task_id and t.status = 'in_progress'
       and not exists (select 1 from public.task_time_entries e where e.task_id = t.id and e.ended_at is null);
  end loop;
  insert into public.task_time_entries (task_id, profile_id) values (p_task, auth.uid()) returning id into v_id;
  update public.tasks set status = 'in_progress' where id = p_task and status in ('not_started', 'on_hold');
  return v_id;
end $$;

-- Status -> timer. Runs as definer so it can close entries (they have no write policy).
create or replace function app.tasks_status_timer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.status = old.status or old.status <> 'in_progress' and new.status <> 'completed' then
    return null;
  end if;
  for r in
    select id from public.task_time_entries
    where task_id = new.id and ended_at is null
      and (new.status = 'completed' or profile_id = auth.uid())
  loop
    perform app.timer_close(r.id, now(), false);
  end loop;
  return null;
end $$;
revoke execute on function app.tasks_status_timer() from public, anon, authenticated;
create trigger tasks_status_timer after update of status on public.tasks
  for each row execute function app.tasks_status_timer();

-- Plan board: move the planned minutes of one person's day to another day (actual time stays where it was logged).
-- Security invoker: the day-log RLS decides whose plans you may move.
create or replace function public.tasks_move_plan(p_task uuid, p_profile uuid, p_from date, p_to date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  src public.task_day_logs;
begin
  if p_from = p_to then return; end if;
  select * into src from public.task_day_logs
   where task_id = p_task and profile_id = p_profile and work_date = p_from for update;
  if src.id is null or src.planned_minutes = 0 then
    raise exception 'nothing planned on that day' using errcode = 'no_data_found';
  end if;
  insert into public.task_day_logs (task_id, profile_id, work_date, planned_minutes)
  values (p_task, p_profile, p_to, src.planned_minutes)
  on conflict (task_id, profile_id, work_date)
  do update set planned_minutes = least(public.task_day_logs.planned_minutes + excluded.planned_minutes, 1440);
  if src.actual_minutes = 0 and src.note is null then
    delete from public.task_day_logs where id = src.id;
  else
    update public.task_day_logs set planned_minutes = 0 where id = src.id;
  end if;
end $$;
revoke execute on function public.tasks_move_plan(uuid, uuid, date, date) from public, anon;
grant execute on function public.tasks_move_plan(uuid, uuid, date, date) to authenticated;
