begin;
select no_plan();

insert into auth.users (id, email) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa250', 'assistant-usage@example.com');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa250","role":"authenticated"}', true);
insert into public.ai_usage (task, prompt_version, model, cost_usd, result, created_at) values
  ('interpretTransactionAlert', 'v1', 'claude-opus-5-5', 0.003000, 'ok', '2026-12-02T15:00:00Z');
insert into public.ai_usage (task, prompt_version, model, cost_usd, result, scope, code_executions, created_at) values
  ('assistant', 'v1', 'claude-sonnet-5-5', 0.040000, 'ok', 'assistant', 2, '2026-12-03T15:00:00Z'),
  ('assistant', 'v1', 'claude-sonnet-5-5', 0, 'refusal', 'assistant', 0, '2026-12-03T15:01:00Z'),
  ('assistant', 'v1', 'claude-sonnet-5-5', 0, 'turn_limit', 'assistant', 0, '2026-12-03T15:02:00Z');

select is((select scope from public.ai_usage where task = 'interpretTransactionAlert'), 'capture', 'una fila sin ámbito es de la captura');
select is(public.ai_usage_spent_since('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa250', '2026-12-01T05:00:00Z'), '0.003000', 'sin ámbito suma solo la captura');
select is(public.ai_usage_spent_since('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa250', '2026-12-01T05:00:00Z', 'capture'), '0.003000', 'la captura no cuenta el asistente');
select is(public.ai_usage_spent_since('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaa250', '2026-12-01T05:00:00Z', 'assistant'), '0.040000', 'el asistente no cuenta la captura');
select is((select sum(code_executions) from public.ai_usage), 2::bigint, 'guarda cuántas ejecuciones de código hubo');
select throws_ok($$ insert into public.ai_usage (task, prompt_version, model, result, scope) values ('x', 'v1', 'claude-opus-5-5', 'ok', 'otro') $$,
  '23514', null, 'el ámbito es uno de los conocidos');
select throws_ok($$ insert into public.ai_usage (task, prompt_version, model, result, code_executions) values ('x', 'v1', 'claude-opus-5-5', 'ok', -1) $$,
  '23514', null, 'las ejecuciones no son negativas');

select * from finish();
rollback;
