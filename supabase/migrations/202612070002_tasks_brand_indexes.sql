-- Module: tasks. Cover the brand_id foreign keys (performance advisor: unindexed_foreign_keys).
create index if not exists tasks_brand_idx on public.tasks (brand_id);
create index if not exists task_day_logs_brand_idx on public.task_day_logs (brand_id);
create index if not exists task_time_entries_brand_idx on public.task_time_entries (brand_id);
create index if not exists task_comments_brand_idx on public.task_comments (brand_id);
create index if not exists task_activity_brand_idx on public.task_activity (brand_id);
create index if not exists late_work_sessions_brand_idx on public.late_work_sessions (brand_id);
create index if not exists late_work_items_brand_idx on public.late_work_items (brand_id);
