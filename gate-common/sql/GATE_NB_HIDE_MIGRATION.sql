-- GATE_NB_HIDE_MIGRATION.sql  (2026-12-17)
-- Gates (Gate-1 / Gate-2, every build): the NB sections can be HIDDEN for every gate phone by an Admin / MD from the launcher
-- (hidden trigger: the Sarv India logo pressed 5 times, then the user's own PIN):
--   1) New Inward Entry > Entry Type = INWARD NB button
--   2) the IN-NB- / G1-IN-NB- entries in Inward Status (Out tab, last 2 days)
--   3) Reports: INNB (INWARD NB), PKG-NB (DISPATCH PACKING NON-BILL), WSG-NB (OUT FROM WASTE ENTRY NB)
-- The switch is one row of app_settings: key 'gate_nb_hidden' = {hidden, at, by}. Default (no row) = shown, as before.
--   public.gate_nb_cfg_get(p_token)                 any gate / launcher session: { hidden, canSet, updatedAt, updatedBy }
--   public.gate_nb_cfg_set(p_token, p_hidden, p_pin) Admin or MD role + the caller's OWN PIN; logged in gate_nb_cfg_log
-- VOLATILE on purpose (gate_vis_me_ writes app_sessions; a STABLE function runs read only and would answer NO_SESSION).
-- Idempotent.
create table if not exists public.gate_nb_cfg_log (
  id      bigserial primary key,
  at      timestamptz not null default now(),
  by_id   uuid,
  by_name text,
  hidden  boolean not null
);
alter table public.gate_nb_cfg_log enable row level security;

create or replace function public.gate_nb_cfg_get(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  u jsonb := public.gate_vis_me_(p_token);
  v jsonb;
  v_can boolean;
begin
  if u is null then return jsonb_build_object('success', false, 'error', 'NO_SESSION'); end if;
  select s.value into v from public.app_settings s where s.key = 'gate_nb_hidden';
  v_can := coalesce((u->>'isAdmin')::boolean, false)
        or coalesce(u->>'primary_role', '') = 'USER_MD_PIN'
        or (jsonb_typeof(u->'roles') = 'array' and (u->'roles') ? 'USER_MD_PIN');
  return jsonb_build_object('success', true,
    'hidden', coalesce((v->>'hidden')::boolean, false),
    'canSet', v_can,
    'updatedAt', v->>'at', 'updatedBy', v->>'by');
end $$;

create or replace function public.gate_nb_cfg_set(p_token text, p_hidden boolean, p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  u jsonb := public.gate_vis_me_(p_token);
  v_me uuid;
  v_name text;
begin
  if u is null then return jsonb_build_object('success', false, 'error', 'NO_SESSION'); end if;
  if not (coalesce((u->>'isAdmin')::boolean, false)
          or coalesce(u->>'primary_role', '') = 'USER_MD_PIN'
          or (jsonb_typeof(u->'roles') = 'array' and (u->'roles') ? 'USER_MD_PIN')) then
    return jsonb_build_object('success', false, 'error', 'NOT_ALLOWED');
  end if;
  if p_hidden is null then return jsonb_build_object('success', false, 'error', 'BAD_DATA'); end if;
  v_me := (u->>'id')::uuid;
  if coalesce(p_pin, '') = '' or not public.verify_app_user_pin(v_me, p_pin) then
    return jsonb_build_object('success', false, 'error', 'WRONG_PIN');
  end if;
  v_name := coalesce(u->>'name', u->>'user_name');
  insert into public.app_settings (key, value, updated_at)
  values ('gate_nb_hidden', jsonb_build_object('hidden', p_hidden, 'at', now(), 'by', v_name), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into public.gate_nb_cfg_log (by_id, by_name, hidden) values (v_me, v_name, p_hidden);
  return jsonb_build_object('success', true, 'hidden', p_hidden);
end $$;

grant execute on function public.gate_nb_cfg_get(text) to anon, authenticated;
grant execute on function public.gate_nb_cfg_set(text, boolean, text) to anon, authenticated;
