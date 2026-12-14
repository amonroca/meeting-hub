# telegram-webhook

Recebe as atualizações do bot do Telegram. Roda com `verify_jwt = false` (o Telegram não envia JWT),
mas exige o header `X-Telegram-Bot-Api-Secret-Token` igual ao secret `TELEGRAM_WEBHOOK_SECRET`.
Header ausente ou divergente → `401`, sem processar o update.

## Configuração

```bash
supabase secrets set TELEGRAM_WEBHOOK_SECRET=<valor aleatório, 1-256 caracteres: A-Z a-z 0-9 _ ->
```

Registre o webhook com o mesmo valor em `secret_token`:

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -d "url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

## Outros segredos de autenticação

- `CRON_SECRET`: exigido por `send-scheduled-reminders` no header `x-cron-secret` (ver migration `20260513_cron_secret_header.sql`).
- Demais funções: exigem JWT de usuário ativo; a organização é sempre a de `user_profiles.organization_id`
  (`organizationId` divergente no corpo → `403`). Chamadas internas entre funções usam a service_role key
  (comparada ao valor do ambiente): `send-scheduled-reminders` → `google-calendar-events`/`send-telegram-reminders`;
  `telegram-webhook` → `google-calendar-events`/`get-trello-tasks` e a si mesma (reenvia o secret).
