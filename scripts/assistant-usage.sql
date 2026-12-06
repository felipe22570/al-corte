-- Step 64: what the assistant spent during the validation, read-only. `ai_usage` keeps one row per model call and never
-- any content (D42, D84), so this only counts calls, tokens, cost and latency. Run it in the Supabase SQL editor; change
-- the two dates of the period.
--
-- A row is one API call; a turn (one question) makes 1 to 8. Turns are rebuilt from the gaps between calls: a new turn
-- starts when more than 15 seconds pass after the previous call ended, which is the time the owner takes to read and
-- type. It is an estimate, good enough for p50 and p90.

with params as (
  select timestamptz '2026-12-06 00:00 America/Bogota' as since, timestamptz '2026-12-20 00:00 America/Bogota' as until
),
calls as (
  select u.*, u.created_at - make_interval(secs => u.latency_ms / 1000.0) as started_at
  from public.ai_usage u, params p
  where u.scope = 'assistant' and u.created_at >= p.since and u.created_at < p.until
),
ordered as (
  select c.*, case
      when lag(c.created_at) over (partition by c.user_id order by c.created_at) is null then 1
      when c.started_at - lag(c.created_at) over (partition by c.user_id order by c.created_at) > interval '15 seconds' then 1
      else 0
    end as starts_turn
  from calls c
),
turns as (
  select o.*, sum(o.starts_turn) over (partition by o.user_id order by o.created_at) as turn
  from ordered o
),
per_turn as (
  select user_id, turn, count(*) as calls, sum(cost_usd) as cost_usd, sum(code_executions) as code_runs,
    extract(epoch from max(created_at) - min(started_at)) as seconds,
    bool_or(result in ('turn_limit', 'api_error', 'timeout', 'refusal', 'invalid_output', 'budget_exceeded')) as failed
  from turns group by user_id, turn
)
select
  (select count(*) from per_turn) as turns_estimated,
  (select count(*) from calls) as calls,
  (select count(*) from per_turn where failed) as turns_with_failure,
  (select round(sum(cost_usd), 4) from calls) as cost_total_usd,
  (select round(avg(cost_usd), 4) from per_turn) as cost_per_turn_mean_usd,
  (select round(max(cost_usd), 4) from per_turn) as cost_per_turn_max_usd,
  (select round(percentile_cont(0.5) within group (order by seconds)::numeric, 1) from per_turn) as latency_p50_s,
  (select round(percentile_cont(0.9) within group (order by seconds)::numeric, 1) from per_turn) as latency_p90_s,
  (select round(avg(calls), 1) from per_turn) as calls_per_turn,
  (select sum(code_runs) from per_turn) as code_executions,
  (select string_agg(distinct model, ', ') from calls) as models,
  (select string_agg(result || ' ' || n, ', ') from (select result, count(*) as n from calls group by result order by result) r) as results,
  -- The capture keeps its own budget (D69): its spending in the same period, to check it was not affected.
  (select round(coalesce(sum(cost_usd), 0), 4) from public.ai_usage u, params p where u.scope = 'capture' and u.created_at >= p.since and u.created_at < p.until) as capture_cost_usd;
