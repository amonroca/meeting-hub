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
    where id = v_profile_id
      and email_confirmed_at is not null;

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

create or replace function public.remove_member(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_org_id uuid;
    v_target_role public.app_role;
    v_target_active boolean;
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

    select role, is_active
    into v_target_role, v_target_active
    from public.user_profiles
    where id = p_user_id
      and organization_id = v_org_id
    for update;

    if not found then
        raise exception 'Member is not in this organization.';
    end if;

    if v_target_role = 'admin' and v_target_active then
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

revoke insert, update on public.organization_invites from authenticated;
revoke insert (
    organization_id, email, role, token_hash, expires_at, created_by
) on public.organization_invites from authenticated;
revoke update (revoked_at) on public.organization_invites from authenticated;
drop policy if exists "organization_invites_admin_insert" on public.organization_invites;
drop policy if exists "organization_invites_admin_update" on public.organization_invites;

revoke execute on function public.current_organization_id() from public, anon;
revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.current_user_role() to authenticated;
