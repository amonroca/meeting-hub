create table if not exists public.organization_invites (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    email citext not null,
    role public.app_role not null default 'user',
    token_hash text not null unique,
    expires_at timestamptz not null,
    accepted_at timestamptz,
    accepted_by uuid references public.user_profiles(id) on delete set null,
    revoked_at timestamptz,
    created_by uuid references public.user_profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists idx_organization_invites_org_email
    on public.organization_invites (organization_id, email);

create unique index if not exists idx_organization_invites_pending
    on public.organization_invites (organization_id, email)
    where accepted_at is null and revoked_at is null;

alter table public.organization_invites enable row level security;

revoke all on public.organization_invites from public, anon, authenticated;
grant select (
    id,
    organization_id,
    email,
    role,
    expires_at,
    accepted_at,
    accepted_by,
    revoked_at,
    created_by,
    created_at
) on public.organization_invites to authenticated;
grant insert (
    organization_id,
    email,
    role,
    token_hash,
    expires_at,
    created_by
) on public.organization_invites to authenticated;
grant update (revoked_at) on public.organization_invites to authenticated;

drop policy if exists "organization_invites_admin_select" on public.organization_invites;
create policy "organization_invites_admin_select"
    on public.organization_invites for select to authenticated
    using (
        exists (
            select 1
            from public.user_profiles p
            where p.id = auth.uid()
              and p.organization_id = organization_invites.organization_id
              and p.role = 'admin'
              and p.is_active
        )
    );

drop policy if exists "organization_invites_admin_insert" on public.organization_invites;
create policy "organization_invites_admin_insert"
    on public.organization_invites for insert to authenticated
    with check (
        created_by = auth.uid()
        and exists (
            select 1
            from public.user_profiles p
            where p.id = auth.uid()
              and p.organization_id = organization_invites.organization_id
              and p.role = 'admin'
              and p.is_active
        )
    );

drop policy if exists "organization_invites_admin_update" on public.organization_invites;
create policy "organization_invites_admin_update"
    on public.organization_invites for update to authenticated
    using (
        exists (
            select 1
            from public.user_profiles p
            where p.id = auth.uid()
              and p.organization_id = organization_invites.organization_id
              and p.role = 'admin'
              and p.is_active
        )
        and accepted_at is null
        and revoked_at is null
    )
    with check (
        exists (
            select 1
            from public.user_profiles p
            where p.id = auth.uid()
              and p.organization_id = organization_invites.organization_id
              and p.role = 'admin'
              and p.is_active
        )
        and accepted_at is null
        and revoked_at is not null
    );

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
    select organization_id
    from public.user_profiles
    where id = auth.uid()
      and is_active
$$;

create or replace function public.current_user_role()
returns public.app_role
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
    select role
    from public.user_profiles
    where id = auth.uid()
      and is_active
$$;

create or replace function public.handle_user_profile_sync()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    insert into public.user_profiles (
        id,
        organization_id,
        full_name,
        email,
        last_sign_in_at
    )
    values (
        new.id,
        null,
        coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
        new.email,
        now()
    )
    on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
        last_sign_in_at = now(),
        updated_at = now();

    return new;
end;
$$;

create or replace function public.invite_token_hash(p_token text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_crypto_schema name;
    v_hash text;
begin
    select n.nspname
    into v_crypto_schema
    from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto';

    if v_crypto_schema is null then
        raise exception 'Invite token hashing is unavailable.';
    end if;

    execute pg_catalog.format(
        'select pg_catalog.encode(%I.digest($1, %L), %L)',
        v_crypto_schema,
        'sha256',
        'hex'
    )
    into v_hash
    using p_token;

    return v_hash;
end;
$$;

revoke all on function public.invite_token_hash(text) from public, anon, authenticated;

create or replace function public.create_invite(
    p_email text,
    p_role public.app_role default 'user',
    p_expires_in_days integer default 7
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_org_id uuid;
    v_token text;
    v_token_hash text;
    v_invite public.organization_invites%rowtype;
    v_crypto_schema name;
begin
    if auth.uid() is null then
        raise exception 'Authentication required.';
    end if;

    if p_email is null or pg_catalog.strpos(pg_catalog.btrim(p_email), '@') < 2 then
        raise exception 'Enter a valid email address.';
    end if;

    if p_role is null then
        raise exception 'Invite role is required.';
    end if;

    if p_expires_in_days is null or p_expires_in_days < 1 or p_expires_in_days > 365 then
        raise exception 'Invite expiration must be between 1 and 365 days.';
    end if;

    select organization_id
    into v_org_id
    from public.user_profiles
    where id = auth.uid()
      and is_active
      and role = 'admin';

    if v_org_id is null then
        raise exception 'Only an active organization admin can create invites.';
    end if;

    perform 1
    from public.organizations
    where id = v_org_id
    for update;

    perform 1
    from public.user_profiles
    where id = auth.uid()
      and organization_id = v_org_id
      and role = 'admin'
      and is_active
    for update;

    if not found then
        raise exception 'Only an active organization admin can create invites.';
    end if;

    if exists (
        select 1
        from public.user_profiles
        where organization_id = v_org_id
          and pg_catalog.lower(email::text) = pg_catalog.lower(pg_catalog.btrim(p_email))
          and is_active
    ) then
        raise exception 'This email is already an active member of the organization.';
    end if;

    update public.organization_invites
    set revoked_at = now()
    where organization_id = v_org_id
      and pg_catalog.lower(email::text) = pg_catalog.lower(pg_catalog.btrim(p_email))
      and accepted_at is null
      and revoked_at is null;

    select n.nspname
    into v_crypto_schema
    from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto';

    if v_crypto_schema is null then
        raise exception 'Invite token generation is unavailable.';
    end if;

    execute pg_catalog.format(
        'select pg_catalog.encode(%I.gen_random_bytes(32), %L)',
        v_crypto_schema,
        'hex'
    )
    into v_token;

    v_token_hash := public.invite_token_hash(v_token);

    insert into public.organization_invites (
        organization_id,
        email,
        role,
        token_hash,
        expires_at,
        created_by
    )
    values (
        v_org_id,
        pg_catalog.btrim(p_email),
        p_role,
        v_token_hash,
        now() + pg_catalog.make_interval(days => p_expires_in_days),
        auth.uid()
    )
    returning * into v_invite;

    return pg_catalog.jsonb_build_object(
        'id', v_invite.id,
        'email', v_invite.email::text,
        'role', v_invite.role::text,
        'expires_at', v_invite.expires_at,
        'token', v_token
    );
end;
$$;

create or replace function public.accept_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_invite public.organization_invites%rowtype;
    v_auth_email text;
    v_profile_org_id uuid;
    v_profile_id uuid := auth.uid();
begin
    if v_profile_id is null then
        raise exception 'Authentication required.';
    end if;

    if p_token is null or p_token = '' then
        raise exception 'Invite is invalid, expired, revoked, already used, or does not match the signed-in account.';
    end if;

    select *
    into v_invite
    from public.organization_invites
    where token_hash = public.invite_token_hash(p_token)
    for update;

    if not found
       or v_invite.revoked_at is not null
       or v_invite.accepted_at is not null
       or v_invite.expires_at <= now() then
        raise exception 'Invite is invalid, expired, revoked, already used, or does not match the signed-in account.';
    end if;

    select email
    into v_auth_email
    from auth.users
    where id = v_profile_id;

    if not found
       or v_auth_email is null
       or pg_catalog.lower(v_auth_email) <> pg_catalog.lower(v_invite.email::text) then
        raise exception 'Invite is invalid, expired, revoked, already used, or does not match the signed-in account.';
    end if;

    select organization_id
    into v_profile_org_id
    from public.user_profiles
    where id = v_profile_id
    for update;

    if not found then
        raise exception 'The signed-in profile is unavailable.';
    end if;

    if v_profile_org_id is not null then
        raise exception 'Profile is already associated with an organization.';
    end if;

    update public.organization_invites
    set accepted_at = now(),
        accepted_by = v_profile_id
    where id = v_invite.id
      and accepted_at is null
      and revoked_at is null
      and expires_at > now();

    if not found then
        raise exception 'Invite is invalid, expired, revoked, already used, or does not match the signed-in account.';
    end if;

    update public.user_profiles
    set organization_id = v_invite.organization_id,
        role = v_invite.role,
        is_active = true,
        email = v_auth_email,
        updated_at = now()
    where id = v_profile_id
      and organization_id is null;

    if not found then
        raise exception 'Profile is already associated with an organization.';
    end if;

    return pg_catalog.jsonb_build_object(
        'accepted', true,
        'organization_id', v_invite.organization_id,
        'role', v_invite.role::text
    );
end;
$$;

create or replace function public.revoke_invite(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_org_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Authentication required.';
    end if;

    select organization_id
    into v_org_id
    from public.user_profiles
    where id = auth.uid()
      and is_active
      and role = 'admin';

    if v_org_id is null then
        raise exception 'Only an active organization admin can revoke invites.';
    end if;

    perform 1
    from public.organizations
    where id = v_org_id
    for update;

    perform 1
    from public.user_profiles
    where id = auth.uid()
      and organization_id = v_org_id
      and role = 'admin'
      and is_active
    for update;

    if not found then
        raise exception 'Only an active organization admin can revoke invites.';
    end if;

    update public.organization_invites
    set revoked_at = now()
    where id = p_invite_id
      and organization_id = v_org_id
      and accepted_at is null
      and revoked_at is null;

    if not found then
        raise exception 'Invite is unavailable or has already been accepted or revoked.';
    end if;

    return pg_catalog.jsonb_build_object('revoked', true, 'id', p_invite_id);
end;
$$;

create or replace function public.remove_member(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_org_id uuid;
    v_target_role public.app_role;
    v_admin_count bigint;
begin
    if auth.uid() is null then
        raise exception 'Authentication required.';
    end if;

    select organization_id
    into v_org_id
    from public.user_profiles
    where id = auth.uid()
      and is_active
      and role = 'admin';

    if v_org_id is null then
        raise exception 'Only an active organization admin can remove members.';
    end if;

    if p_user_id = auth.uid() then
        raise exception 'Admins cannot remove themselves.';
    end if;

    perform 1
    from public.organizations
    where id = v_org_id
    for update;

    perform 1
    from public.user_profiles
    where id = auth.uid()
      and organization_id = v_org_id
      and role = 'admin'
      and is_active
    for update;

    if not found then
        raise exception 'Only an active organization admin can remove members.';
    end if;

    select role
    into v_target_role
    from public.user_profiles
    where id = p_user_id
      and organization_id = v_org_id
    for update;

    if not found then
        raise exception 'Member is not in this organization.';
    end if;

    if v_target_role = 'admin' then
        select count(*)
        into v_admin_count
        from public.user_profiles
        where organization_id = v_org_id
          and role = 'admin'
          and is_active;

        if v_admin_count <= 1 then
            raise exception 'The last active admin cannot be removed.';
        end if;
    end if;

    update public.user_profiles
    set organization_id = null,
        is_active = false,
        updated_at = now()
    where id = p_user_id
      and organization_id = v_org_id;

    return pg_catalog.jsonb_build_object('removed', true, 'user_id', p_user_id);
end;
$$;

revoke all on function public.create_invite(text, public.app_role, integer) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.revoke_invite(uuid) from public, anon;
revoke all on function public.remove_member(uuid) from public, anon;
grant execute on function public.create_invite(text, public.app_role, integer) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;

drop policy if exists "profiles_select_self" on public.user_profiles;
create policy "profiles_select_self"
    on public.user_profiles for select to authenticated
    using (id = auth.uid());

drop policy if exists "profiles_admin_manage" on public.user_profiles;
drop policy if exists "profiles_admin_update" on public.user_profiles;
create policy "profiles_admin_update"
    on public.user_profiles for update to authenticated
    using (
        organization_id = public.current_organization_id()
        and public.current_user_role() = 'admin'
    )
    with check (
        organization_id = public.current_organization_id()
        and public.current_user_role() = 'admin'
    );

revoke insert, delete on public.user_profiles from public, anon, authenticated;
revoke update on public.user_profiles from public, anon, authenticated;
grant update (
    full_name,
    avatar_url,
    telegram_link_token,
    telegram_chat_id,
    notification_meeting_types
) on public.user_profiles to authenticated;

drop policy if exists "Membros da org visualizam confirmações" on public.meeting_confirmations;
create policy "Membros da org visualizam confirmações"
    on public.meeting_confirmations for select to authenticated
    using (organization_id = public.current_organization_id());

drop policy if exists "Usuário registra própria confirmação" on public.meeting_confirmations;
create policy "Usuário registra própria confirmação"
    on public.meeting_confirmations for insert to authenticated
    with check (
        user_id = auth.uid()
        and organization_id = public.current_organization_id()
    );

drop policy if exists "Usuário atualiza própria confirmação" on public.meeting_confirmations;
create policy "Usuário atualiza própria confirmação"
    on public.meeting_confirmations for update to authenticated
    using (
        user_id = auth.uid()
        and organization_id = public.current_organization_id()
    )
    with check (
        user_id = auth.uid()
        and organization_id = public.current_organization_id()
    );

drop policy if exists "Admins gerenciam contatos externos" on public.telegram_contacts;
create policy "Admins gerenciam contatos externos"
    on public.telegram_contacts for all to authenticated
    using (
        organization_id = public.current_organization_id()
        and public.current_user_role() = 'admin'
    )
    with check (
        organization_id = public.current_organization_id()
        and public.current_user_role() = 'admin'
    );

drop policy if exists "Membros visualizam contatos externos" on public.telegram_contacts;
create policy "Membros visualizam contatos externos"
    on public.telegram_contacts for select to authenticated
    using (organization_id = public.current_organization_id());

drop policy if exists "Membros visualizam notificações de tarefas" on public.trello_card_notifications;
create policy "Membros visualizam notificações de tarefas"
    on public.trello_card_notifications for select to authenticated
    using (organization_id = public.current_organization_id());

drop policy if exists "Membros inserem notificações de tarefas" on public.trello_card_notifications;
create policy "Membros inserem notificações de tarefas"
    on public.trello_card_notifications for insert to authenticated
    with check (organization_id = public.current_organization_id());

create or replace view public.meeting_minutes_list
with (security_invoker = true)
as
select id,
    organization_id,
    google_event_id,
    title,
    case
        meeting_type
        when 'conselho_estaca' then 'Reunião de Conselho da Estaca'
        when 'coordenacao_missionaria_estaca' then 'Reunião de Coordenação Missionária da Estaca'
        when 'presidencia_estaca' then 'Reunião de Presidência da Estaca'
        when 'sumo_conselho_estaca' then 'Reunião do Sumo Conselho da Estaca'
        else 'Outras Reuniões'
    end as meeting_type_label,
    meeting_type,
    meeting_at,
    drive_file_url,
    attendees,
    trello_cards,
    generation_status,
    created_at
from public.meeting_minutes;

revoke all on public.meeting_minutes_list from public, anon;
grant select on public.meeting_minutes_list to authenticated;
