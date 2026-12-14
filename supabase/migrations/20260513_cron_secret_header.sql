-- Migration: 20260513_cron_secret_header.sql
--
-- A Edge Function send-scheduled-reminders passou a exigir o header x-cron-secret
-- (igual ao secret CRON_SECRET da função). Reagenda os dois jobs de pg_cron enviando o header.
--
-- Pré-requisito: supabase secrets set CRON_SECRET=<valor aleatório longo>
--
-- ANTES DE APLICAR: substitua os placeholders abaixo pelos valores reais do seu projeto:
--   <PROJECT_REF>       → ID do projeto
--   <SERVICE_ROLE_KEY>  → Chave service_role (Dashboard → Settings → API)
--   <CRON_SECRET>       → Mesmo valor do secret CRON_SECRET
do $$ begin if exists (select 1 from cron.job where jobname = 'send-scheduled-reminders') then
    perform cron.unschedule('send-scheduled-reminders');
end if;
if exists (select 1 from cron.job where jobname = 'send-interview-hour-reminders') then
    perform cron.unschedule('send-interview-hour-reminders');
end if;
end $$;
select cron.schedule(
        'send-scheduled-reminders',
        '0 17 * * *',
        $$
        select net.http_post(
                url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-scheduled-reminders',
                headers := '{"Content-Type":"application/json","Authorization":"Bearer <SERVICE_ROLE_KEY>","apikey":"<SERVICE_ROLE_KEY>","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
                body := '{}'::jsonb
            ) $$
    );
select cron.schedule(
        'send-interview-hour-reminders',
        '0 * * * *',
        $$
        select net.http_post(
                url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-scheduled-reminders',
                headers := '{"Content-Type":"application/json","Authorization":"Bearer <SERVICE_ROLE_KEY>","apikey":"<SERVICE_ROLE_KEY>","x-cron-secret":"<CRON_SECRET>"}'::jsonb,
                body := '{"reminderType":"1hour"}'::jsonb
            ) $$
    );
