-- RLS: enabled on every business table with NO policies for anon/authenticated (deny by default).
-- The API connects as the postgres role, which bypasses RLS. Idempotent.

alter table public.users enable row level security;
alter table public.branches enable row level security;
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.counters enable row level security;
alter table public.counter_services enable row level security;
alter table public.staff_counters enable row level security;
alter table public.counter_sessions enable row level security;
alter table public.slot_windows enable row level security;
alter table public.token_sequences enable row level security;
alter table public.service_runtime enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.announcements enable row level security;
alter table public.service_stats_hourly enable row level security;
alter table public.daily_user_counts enable row level security;
