# Data schema do projeto

## Dados armazenados no Supabase

O Supabase armazena os dados persistentes da aplicação:

- usuários autenticados e seus perfis
- papéis de acesso, com administrador e usuário comum
- preferências do prompt de geração de atas
- conteúdo e metadados das atas geradas

## Tabelas criadas

### organizations

Representa a unidade da aplicação, como uma estaca, workspace ou organização.

Campos principais:

- id
- name
- slug
- timezone

### user_profiles

Complementa a tabela nativa de autenticação do Supabase.

Campos principais:

- id vinculado ao auth.users
- organization_id
- full_name
- email
- role com admin ou user
- is_active

### organization_settings

Guarda as preferências da organização que continuam em uso.

Campos principais:

- minutes_prompt
- allowed_email_domains

### integration_connections

Mantém uma estrutura genérica para conexões próprias futuras. As conexões com Trello e Google foram removidas.

Campos principais:

- provider
- status
- external_account_email
- external_resource_id
- credentials_ref
- scopes
- last_sync_at

### meeting_minutes

Armazena o conteúdo e os metadados das atas geradas no Meeting Hub.

Campos principais:

- google_event_id (identificador legado, também usado para geração manual)
- title
- meeting_type
- meeting_at
- minutes_content
- summary
- attendees
- generation_status

## Coisas importantes que estavam faltando e eu incluí

Além da tabela de usuários, existem três pontos importantes para o sistema funcionar bem:

1. organização ou estaca
   - para separar dados por unidade e controlar permissões

2. conteúdo das atas
   - o conteúdo gerado é armazenado com os metadados para continuar acessível sem armazenamento externo

## Filtros suportados

A tabela de atas foi preparada para filtrar por:

- data da reunião
- tipo de reunião
- status de geração

Tipos cadastrados:

- Reunião de Conselho da Estaca
- Reunião de Coordenação Missionária da Estaca
- Reunião de Presidência da Estaca
- Outras Reuniões

## Arquivo SQL

O schema completo está em:

- supabase/migrations
