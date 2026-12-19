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

revoke execute on function public.current_organization_id() from public, anon;
revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.current_user_role() to authenticated;

drop policy if exists "minutes_select_same_org" on public.meeting_minutes;
create policy "minutes_select_same_org"
    on public.meeting_minutes for select to authenticated
    using (organization_id = public.current_organization_id());

drop policy if exists "minutes_insert_same_org" on public.meeting_minutes;
create policy "minutes_insert_same_org"
    on public.meeting_minutes for insert to authenticated
    with check (organization_id = public.current_organization_id());

drop policy if exists "minutes_update_same_org" on public.meeting_minutes;
create policy "minutes_update_same_org"
    on public.meeting_minutes for update to authenticated
    using (organization_id = public.current_organization_id())
    with check (organization_id = public.current_organization_id());

create or replace function public.get_invite_details(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_details jsonb;
begin
    if p_token is null or p_token = '' then
        raise exception 'Invite is invalid, expired, revoked, or already used.';
    end if;

    select pg_catalog.jsonb_build_object(
        'organization_name', o.name,
        'role', i.role::text
    )
    into v_details
    from public.organization_invites i
    join public.organizations o on o.id = i.organization_id
    where i.token_hash = public.invite_token_hash(p_token)
      and i.revoked_at is null
      and i.accepted_at is null
      and i.expires_at > now();

    if v_details is null then
        raise exception 'Invite is invalid, expired, revoked, or already used.';
    end if;

    return v_details;
end;
$$;

revoke all on function public.get_invite_details(text) from public;
grant execute on function public.get_invite_details(text) to anon, authenticated;

alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_link_codes from public, anon, authenticated;
grant all on public.telegram_link_codes to service_role;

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

create or replace function public.add_telegram_contact(
    p_organization_id uuid,
    p_full_name text,
    p_role text,
    p_meeting_types text[],
    p_link_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_chat_id bigint;
    v_contact public.telegram_contacts%rowtype;
    v_code text := pg_catalog.upper(pg_catalog.btrim(p_link_code));
begin
    if auth.uid() is null
       or not exists (
           select 1
           from public.user_profiles p
           where p.id = auth.uid()
             and p.organization_id = p_organization_id
             and p.is_active
             and p.role = 'admin'
       ) then
        raise exception 'Only an active organization admin can add contacts.';
    end if;

    if v_code is null or v_code = '' or p_full_name is null or pg_catalog.btrim(p_full_name) = '' then
        raise exception 'Contact details or linking code are invalid.';
    end if;

    select telegram_chat_id
    into v_chat_id
    from public.telegram_link_codes
    where code = v_code
      and expires_at > now()
    for update;

    if not found then
        raise exception 'Contact details or linking code are invalid.';
    end if;

    insert into public.telegram_contacts (
        organization_id,
        full_name,
        role,
        telegram_chat_id,
        meeting_types,
        created_by
    )
    values (
        p_organization_id,
        pg_catalog.btrim(p_full_name),
        p_role,
        v_chat_id,
        coalesce(p_meeting_types, '{}'::text[]),
        auth.uid()
    )
    returning * into v_contact;

    delete from public.telegram_link_codes
    where code = v_code;

    return pg_catalog.jsonb_build_object(
        'id', v_contact.id,
        'full_name', v_contact.full_name,
        'role', v_contact.role,
        'telegram_chat_id', v_contact.telegram_chat_id,
        'meeting_types', v_contact.meeting_types
    );
exception
    when unique_violation then
        raise exception 'This Telegram account is already linked to a contact.';
end;
$$;

revoke all on function public.add_telegram_contact(uuid, text, text, text[], text) from public, anon;
grant execute on function public.add_telegram_contact(uuid, text, text, text[], text) to authenticated;
