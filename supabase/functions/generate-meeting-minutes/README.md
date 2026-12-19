# generate-meeting-minutes

Edge Function que recebe a transcrição, gera a ata com Azure OpenAI e salva o conteúdo no Supabase.

## Fluxo

1. Registra a ata com status `processing`.
2. Lê o prompt opcional da organização.
3. Gera o conteúdo com Azure OpenAI.
4. Salva o conteúdo e atualiza o status para `ready`.

Em caso de erro, o registro é atualizado para `failed`. A função não usa Google Drive nem Trello.

## Payload (POST)

```json
{
  "googleEventId": "identificador da reunião (obrigatório)",
  "title": "string (obrigatório)",
  "meetingType": "conselho_estaca | presidencia_estaca | ... (obrigatório)",
  "meetingAt": "ISO 8601 (obrigatório)",
  "transcript": "string com a transcrição (obrigatório)",
  "organizationId": "uuid (obrigatório)",
  "attendees": ["Nome 1", "Nome 2"]
}
```

## Resposta de sucesso

```json
{
  "success": true,
  "minutesContent": "Conteúdo completo da ata"
}
```

## Secrets necessárias

| Secret | Descrição |
| --- | --- |
| `AZURE_OPENAI_ENDPOINT` | URL do endpoint Azure OpenAI |
| `AZURE_OPENAI_API_KEY` | Chave de API do Azure OpenAI |
| `AZURE_OPENAI_DEPLOYMENT` | Nome do deployment |
| `SUPABASE_URL` | URL do projeto Supabase (injetada automaticamente) |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave service role (injetada automaticamente) |
