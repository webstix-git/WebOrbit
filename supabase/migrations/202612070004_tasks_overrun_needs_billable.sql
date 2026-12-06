-- Module: tasks. Overrun only exists once a billable figure is set (user decision 2026-12-06:
-- "if there is billable, then it compares with the logged and calculates the overrun").
create or replace view public.task_time_summary with (security_invoker = true) as
select t.id as task_id,
       t.kind,
       t.billable_minutes,
       coalesce(sum(l.planned_minutes), 0)::int as planned_minutes,
       coalesce(sum(l.actual_minutes), 0)::int as total_minutes,
       least(coalesce(sum(l.actual_minutes), 0), t.billable_minutes)::int as within_billable_minutes,
       case when t.billable_minutes > 0
            then greatest(coalesce(sum(l.actual_minutes), 0) - t.billable_minutes, 0) else 0 end::int as overrun_minutes
from public.tasks t
left join public.task_day_logs l on l.task_id = t.id
group by t.id;
