delete from public.organization_secrets
where trello_api_key is not null
   or trello_token is not null;

delete from public.integration_connections
where provider in ('trello', 'google_calendar', 'google_drive');

alter table public.organization_settings
    drop column if exists trello_api_key,
    drop column if exists trello_token,
    drop column if exists trello_board_id,
    drop column if exists trello_list_map,
    drop column if exists default_calendar_id,
    drop column if exists drive_root_folder_id,
    drop column if exists type_folder_map;

drop function if exists public.set_trello_credentials(text, text);
drop function if exists public.get_trello_credentials_status();

alter table public.meeting_minutes
    alter column drive_file_id drop not null,
    alter column drive_file_url drop not null,
    add column if not exists minutes_content text;

update public.meeting_minutes
set trello_cards = '[]'::jsonb
where trello_cards is distinct from '[]'::jsonb;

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
    created_at,
    minutes_content
from public.meeting_minutes;
