-- What Supabase adds around Postgres, as small as the migrations need it to be.
-- The demo runs the real migrations on top of this, inside the visitor's browser.

create role anon;
create role authenticated;
create role service_role bypassrls;

create schema extensions;
create schema auth;
create table auth.users (
  instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
  created_at timestamptz, updated_at timestamptz,
  confirmation_token text, recovery_token text, email_change text, email_change_token_new text
);
create table auth.identities (
  id uuid primary key, user_id uuid, provider_id text, provider text, identity_data jsonb,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz
);
create function auth.role() returns text language sql stable
  as $$ select coalesce(nullif(current_setting('request.role', true), ''), 'service_role') $$;

-- Live updates and the five-minute tick: accepted and never fired.
create publication supabase_realtime;
create schema cron;
create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;

-- Supabase's defaults: tables are open to these roles, and row-level security decides.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public, extensions, auth to anon, authenticated, service_role;

-- The sample login never signs in here, so its password needs no real hash.
create function public.gen_salt(text) returns text language sql as $$ select ''::text $$;
create function public.crypt(text, text) returns text language sql as $$ select ''::text $$;
