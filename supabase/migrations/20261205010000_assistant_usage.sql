-- Step 59 (D69): the assistant has its own monthly budget, apart from the email capture. Each row says which feature
-- spent it; the capture keeps counting only its own rows. Still one row per model call and never any content (D42).
alter table public.ai_usage
  add column scope text not null default 'capture' check (scope in ('capture', 'assistant')),
  -- Code executions of the call (Calcular, D76), billed by container time apart from tokens; free within the monthly hours.
  add column code_executions integer not null default 0 check (code_executions >= 0);

alter table public.ai_usage drop constraint ai_usage_result_check;
alter table public.ai_usage add constraint ai_usage_result_check
  check (result in ('ok', 'invalid_output', 'api_error', 'timeout', 'budget_exceeded', 'refusal', 'turn_limit'));

create index ai_usage_user_scope_created_idx on public.ai_usage (user_id, scope, created_at);

-- Spent in USD since a moment by one feature, as text with its exact decimals. Without a scope it is the capture's, as
-- the ingest route and `runTask` always asked.
drop function public.ai_usage_spent_since(uuid, timestamptz);
create function public.ai_usage_spent_since(p_user_id uuid, p_since timestamptz, p_scope text default 'capture')
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(cost_usd), 0)::text from public.ai_usage where user_id = p_user_id and created_at >= p_since and scope = p_scope;
$$;

revoke all on function public.ai_usage_spent_since(uuid, timestamptz, text) from public, anon;
grant execute on function public.ai_usage_spent_since(uuid, timestamptz, text) to authenticated, service_role;
