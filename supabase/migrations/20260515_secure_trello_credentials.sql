create table public.organization_secrets (
    organization_id uuid primary key references public.organizations(id) on delete cascade,
    trello_api_key text,
    trello_token text,
    updated_at timestamptz not null default now()
);

alter table public.organization_secrets enable row level security;
revoke all on public.organization_secrets from public, anon, authenticated;
grant all on public.organization_secrets to service_role;

insert into public.organization_secrets (
    organization_id,
    trello_api_key,
    trello_token,
    updated_at
)
select
    organization_id,
    trello_api_key,
    trello_token,
    updated_at
from public.organization_settings
where trello_api_key is not null or trello_token is not null
on conflict (organization_id) do update
set trello_api_key = excluded.trello_api_key,
    trello_token = excluded.trello_token,
    updated_at = excluded.updated_at;

alter table public.organization_settings
    drop column trello_api_key,
    drop column trello_token;

drop policy if exists "settings_select_same_org" on public.organization_settings;
drop policy if exists "settings_upsert_same_org" on public.organization_settings;
drop policy if exists "settings_update_same_org" on public.organization_settings;
drop policy if exists "settings_delete_admin" on public.organization_settings;
drop policy if exists "settings_admin_manage" on public.organization_settings;
create policy "settings_admin_manage" on public.organization_settings for all to authenticated
using (
    organization_id = public.current_organization_id()
    and public.current_user_role() = 'admin'
)
with check (
    organization_id = public.current_organization_id()
    and public.current_user_role() = 'admin'
);

drop policy if exists "integrations_select_same_org" on public.integration_connections;
drop policy if exists "integrations_admin_manage" on public.integration_connections;
revoke all on public.integration_connections from anon, authenticated;

create or replace function public.set_trello_credentials(p_api_key text, p_token text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_organization_id uuid := public.current_organization_id();
begin
    if auth.uid() is null
       or v_organization_id is null
       or public.current_user_role() is distinct from 'admin' then
        raise exception 'Apenas administradores ativos podem alterar credenciais do Trello.';
    end if;

    if nullif(btrim(coalesce(p_api_key, '')), '') is null
       and nullif(btrim(coalesce(p_token, '')), '') is null then
        return;
    end if;

    insert into public.organization_secrets as existing (
        organization_id,
        trello_api_key,
        trello_token,
        updated_at
    )
    values (
        v_organization_id,
        nullif(btrim(coalesce(p_api_key, '')), ''),
        nullif(btrim(coalesce(p_token, '')), ''),
        now()
    )
    on conflict (organization_id) do update
    set trello_api_key = coalesce(
            nullif(btrim(coalesce(p_api_key, '')), ''),
            existing.trello_api_key
        ),
        trello_token = coalesce(
            nullif(btrim(coalesce(p_token, '')), ''),
            existing.trello_token
        ),
        updated_at = now();
end;
$$;

create or replace function public.get_trello_credentials_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
    v_organization_id uuid := public.current_organization_id();
    v_api_key_configurada boolean;
    v_token_configurado boolean;
    v_updated_at timestamptz;
begin
    if auth.uid() is null
       or v_organization_id is null
       or public.current_user_role() is distinct from 'admin' then
        raise exception 'Apenas administradores ativos podem consultar o status das credenciais do Trello.';
    end if;

    select nullif(btrim(trello_api_key), '') is not null,
           nullif(btrim(trello_token), '') is not null,
           updated_at
    into v_api_key_configurada, v_token_configurado, v_updated_at
    from public.organization_secrets
    where organization_id = v_organization_id;

    return jsonb_build_object(
        'api_key_configurada', coalesce(v_api_key_configurada, false),
        'token_configurado', coalesce(v_token_configurado, false),
        'updated_at', v_updated_at
    );
end;
$$;

revoke all on function public.set_trello_credentials(text, text) from public, anon;
revoke all on function public.get_trello_credentials_status() from public, anon;
grant execute on function public.set_trello_credentials(text, text) to authenticated;
grant execute on function public.get_trello_credentials_status() to authenticated;
