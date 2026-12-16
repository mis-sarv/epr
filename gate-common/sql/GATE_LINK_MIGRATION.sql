-- ════════════════════════════════════════════════════════════════════════════
-- GATE LINKS (a separate link for Gate-1 and for Gate-2: https://site/gate-1/  and  https://site/gate-2/)          (2026-12-16)
--
-- The link decides the gate. A guard opens his gate's link, logs in with his own Emp Code + PIN and works in the gate app; the launcher is
-- never shown. Only a user who has that gate's app right (HOME_GATE1 / HOME_GATE2, set in Admin Panel › Users › Apps; the Admin has every
-- right) can log in on that link: the server decides, not the page.
--
--   gate_link_login(p_gate, p_emp_code, p_pin)   'G1' / 'G2' + the guard's own Emp Code + PIN
--        -> an ordinary ERP session of THAT user (so entries, PIN checks, deletes and approvals carry his name), whose allowed_apps is
--           the gate's app only (nothing else opens with it).
--           WRONG-PIN WAIT (same rule as the launcher): tries 1 and 2 in a row cost no wait; from the 3rd wrong try the Emp Code waits
--           1 minute, then 2, 3 ... (tries - 2 minutes, at most 60) counted from the last wrong try; a right login clears it. The answer
--           carries fails / left / waitSec (TOO_MANY while waiting), so every phone shows the same timer.
--   gate_link_users(p_gate)                      the Emp Code + name of every active user who has this gate's app right (the page's dropdown)
--   public.gate_link_log                         every login / failure (also the throttle)
-- Errors: LOGIN_FAILED (wrong code / PIN / inactive), NO_GATE_ACCESS (no right for this gate), TOO_MANY, BAD_GATE.
-- Run after SECURITY_PHASE1_MIGRATION.sql (erp_apps_filter_). Independent of GATE_DEVICE_MIGRATION.sql. Idempotent.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.gate_link_log (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  gate      text,
  event     text not null,            -- LOGIN / LOGIN_FAIL
  emp_code  text,
  user_name text,
  ok        boolean not null default true,
  detail    text
);
create index if not exists gate_link_log_try_idx on public.gate_link_log (upper(emp_code), at desc);
alter table public.gate_link_log enable row level security;       -- no policy: only the function below touches it

create or replace function public.gate_link_app_(p_gate text) returns text
language sql immutable as $$ select case upper(coalesce(p_gate, '')) when 'G1' then 'HOME_GATE1' when 'G2' then 'HOME_GATE2' end $$;

-- wrong tries of an Emp Code in a row (since its last good login, within 24 h) and when the last one was
create or replace function public.gate_link_fail_state_(p_emp text, out n integer, out last_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select count(*)::int, max(l.at) from public.gate_link_log l
   where not l.ok and l.detail = 'wrong code / PIN / inactive'
     and upper(btrim(coalesce(l.emp_code, ''))) = upper(btrim(coalesce(p_emp, '')))
     and l.at > now() - interval '24 hours'
     and l.id > coalesce((select max(g.id) from public.gate_link_log g where g.event = 'LOGIN' and upper(btrim(coalesce(g.emp_code, ''))) = upper(btrim(coalesce(p_emp, '')))), 0) $$;

-- seconds still to wait: 0 for the first 2 wrong tries, then (tries - 2) minutes (max 60) after the last one
create or replace function public.gate_link_wait_(p_emp text) returns integer
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select case when s.n >= 3
            then greatest(0, ceil(extract(epoch from (s.last_at + (least(60, s.n - 2)) * interval '1 minute' - now()))))::int
            else 0 end
          from public.gate_link_fail_state_(p_emp) s), 0) $$;

-- the active user of an Emp Code whose PIN is p_pin
create or replace function public.gate_link_user_(p_emp text, p_pin text) returns public.app_users
language plpgsql stable security definer set search_path to 'public' as $$
declare u public.app_users;
begin
  for u in select * from public.app_users x
            where upper(btrim(coalesce(x.emp_code, ''))) = upper(btrim(coalesce(p_emp, ''))) and btrim(coalesce(p_emp, '')) <> ''
              and coalesce(x.is_active, true)
  loop
    if coalesce(public.verify_app_user_pin(u.id, p_pin), false) then return u; end if;
  end loop;
  return null;
end $$;

create or replace function public.gate_link_login(p_gate text, p_emp_code text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path to 'public' as $function$
declare
  v_gate text := upper(btrim(coalesce(p_gate, '')));
  v_app text := public.gate_link_app_(upper(btrim(coalesce(p_gate, ''))));
  u public.app_users; v_apps text[]; v_u jsonb; r jsonb; v_wait integer; v_n integer;
begin
  if v_app is null then return jsonb_build_object('success', false, 'error', 'BAD_GATE'); end if;
  v_wait := public.gate_link_wait_(p_emp_code);
  if v_wait > 0 then return jsonb_build_object('success', false, 'error', 'TOO_MANY', 'waitSec', v_wait); end if;
  u := public.gate_link_user_(p_emp_code, p_pin);
  if u.id is null then
    insert into public.gate_link_log (gate, event, emp_code, ok, detail) values (v_gate, 'LOGIN_FAIL', left(p_emp_code, 40), false, 'wrong code / PIN / inactive');
    select s.n into v_n from public.gate_link_fail_state_(p_emp_code) s;
    return jsonb_build_object('success', false, 'error', 'LOGIN_FAILED', 'fails', coalesce(v_n, 1), 'left', greatest(0, 3 - coalesce(v_n, 1)), 'waitSec', public.gate_link_wait_(p_emp_code));
  end if;
  -- only a user who has THIS gate's app right (the server's own rule: own ON / OFF, Tab Visibility, Admin = all)
  v_u := jsonb_build_object('roles', to_jsonb(u.roles), 'primary_role', u.role, 'app_access', u.app_access);
  v_apps := public.erp_apps_filter_(v_u, array[v_app]);
  if v_apps is null or not (v_app = any(v_apps)) then
    insert into public.gate_link_log (gate, event, emp_code, user_name, ok, detail) values (v_gate, 'LOGIN_FAIL', u.emp_code, u.user_name, false, 'no ' || v_app || ' right');
    return jsonb_build_object('success', false, 'error', 'NO_GATE_ACCESS');
  end if;
  r := public.erp_app_login_unchecked_(p_user_id => u.id, p_pin => p_pin, p_allowed_apps => array[v_app]);
  if coalesce((r->>'success')::boolean, false) is not true then
    insert into public.gate_link_log (gate, event, emp_code, user_name, ok, detail) values (v_gate, 'LOGIN_FAIL', u.emp_code, u.user_name, false, coalesce(r->>'error', 'login'));
    return jsonb_build_object('success', false, 'error', coalesce(r->>'error', 'LOGIN_FAILED'));
  end if;
  insert into public.gate_link_log (gate, event, emp_code, user_name) values (v_gate, 'LOGIN', u.emp_code, u.user_name);
  return r || jsonb_build_object('gate', v_gate);
end $function$;

-- the dropdown of the login page: every active user who has this gate's app right (Emp Code + name, nothing else)
create or replace function public.gate_link_users(p_gate text)
returns jsonb language plpgsql volatile security definer set search_path to 'public' as $function$
declare v_app text := public.gate_link_app_(upper(btrim(coalesce(p_gate, ''))));
begin
  if v_app is null then return jsonb_build_object('success', false, 'error', 'BAD_GATE'); end if;
  return jsonb_build_object('success', true, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('emp', x.emp_code, 'name', x.user_name) order by x.user_name, x.emp_code)
      from (select distinct on (upper(btrim(u.emp_code))) u.emp_code, u.user_name
              from public.app_users u
             where coalesce(u.is_active, true) and btrim(coalesce(u.emp_code, '')) <> ''
               and v_app = any(coalesce(public.erp_apps_filter_(jsonb_build_object('roles', to_jsonb(u.roles), 'primary_role', u.role, 'app_access', u.app_access), array[v_app]), '{}'))
             order by upper(btrim(u.emp_code)), u.user_name) x), '[]'::jsonb));
end $function$;

-- helpers stay internal; the login is open to the anon key (its own checks: gate right + PIN)
drop function if exists public.gate_link_tries_(text);   -- the first version's 5-in-10-minutes rule, replaced by the escalating wait
revoke all on function public.gate_link_app_(text), public.gate_link_fail_state_(text), public.gate_link_wait_(text), public.gate_link_user_(text, text) from public, anon, authenticated;
revoke all on function public.gate_link_login(text, text, text), public.gate_link_users(text) from public;
grant execute on function public.gate_link_login(text, text, text), public.gate_link_users(text) to anon, authenticated;

notify pgrst, 'reload schema';
