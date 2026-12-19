# Auditoria de isolamento por organização

## Inventário do código

- `user_profiles.organization_id` é a fonte de organização para autorização. A migration do fluxo de convites cria perfis novos sem organização; `current_organization_id()` e as Edge Functions recusam perfis inativos ou sem organização.
- As políticas existentes de `meeting_minutes` limitam leitura, inserção e alteração à organização ativa. A migration não altera permissões entre membros da mesma organização (escopo da #29). A view `meeting_minutes_list` usa `security_invoker`, portanto respeita RLS da tabela base.
- `generate-meeting-minutes` autentica antes de persistir, compara eventual `organizationId` do corpo com o perfil, limita gravação e prompt à organização do perfil e registra o usuário em `generated_by`.
- O preview do convite retorna somente nome da organização e papel após validar o token. O nome é consultado pela interface a partir da organização associada ao próprio perfil, sob RLS.
- `telegram_link_codes` agora exige service role. A criação de contato usa uma RPC atômica que confirma administrador ativo da organização, consome o código uma única vez e retorna somente o contato criado; leitura de contatos também exige perfil ativo.

## Resultado agregado dos dados

**Pendente de execução no projeto Supabase autorizado.** Este clone não tem conexão nem serviço Supabase local; nenhum dado de produção foi consultado e não é possível afirmar contagens ou ausência de associações legadas. Não foi feita limpeza de perfis: uma associação antiga não pode ser inferida ou removida com segurança sem a auditoria abaixo.

Depois de aplicar as migrations, execute estas consultas somente de leitura no SQL Editor autorizado. A primeira consulta retorna apenas totais; a segunda apresenta uma linha por organização com rótulos ordinais, sem UUID, nome, e-mail, token ou conteúdo de ata.

```sql
select
    count(*) filter (where is_active and organization_id is null) as active_profiles_without_organization,
    count(*) filter (where not is_active and organization_id is not null) as inactive_profiles_with_organization,
    count(*) filter (
        where organization_id is not null
          and created_at < timestamptz '2026-05-14 00:00:00+00'
          and not exists (
              select 1
              from public.organization_invites i
              where i.accepted_by = user_profiles.id
                and i.organization_id = user_profiles.organization_id
                and i.accepted_at is not null
          )
    ) as possible_pre_invite_associations
from public.user_profiles;
```

```sql
with organization_counts as (
    select
        o.id,
        (select count(*) from public.user_profiles p where p.organization_id = o.id and p.is_active) as active_profiles,
        (select count(*) from public.user_profiles p where p.organization_id = o.id and not p.is_active) as inactive_profiles,
        (select count(*) from public.meeting_minutes m where m.organization_id = o.id) as total_minutes,
        (select count(*) from public.meeting_minutes m where m.organization_id = o.id and m.generation_status = 'ready') as ready_minutes,
        (select count(*) from public.meeting_minutes m where m.organization_id = o.id and m.generation_status = 'processing') as processing_minutes,
        (select count(*) from public.meeting_minutes m where m.organization_id = o.id and m.generation_status = 'failed') as failed_minutes,
        (select count(*) from public.meeting_minutes m where m.organization_id = o.id and m.generation_status = 'archived') as archived_minutes
    from public.organizations o
)
select
    row_number() over (order by id) as organization_number,
    active_profiles,
    inactive_profiles,
    total_minutes,
    ready_minutes,
    processing_minutes,
    failed_minutes,
    archived_minutes
from organization_counts
order by organization_number;
```

`possible_pre_invite_associations` é um indicador para revisão, não prova de atribuição automática indevida: um administrador pode ter associado um perfil manualmente. Não zere associações nem apague histórico com base apenas nesse total. Se a revisão confirmar associações indevidas, prepare uma migration adicional idempotente, preserve histórico e confirme a correção com as mesmas contagens agregadas.

## Testes e próximos passos

Vitest cobre perfil ausente/inativo, organização divergente, consulta de prompt limitada à organização autorizada, preview/aceite do convite e uso da RPC de contato. A RLS precisa de validação adicional no Supabase autorizado com duas organizações e contas de teste; essa configuração não está disponível neste clone. Não use contas ou conteúdo real para esse teste.

`generated_by` agora é preenchido pela geração. O registro de auditoria detalhado de visualizações/edições fica para #37, que especifica o modelo completo de auditoria. Dono do acompanhamento: @amonroca, responsável por encaminhar a issue #37; nenhuma tabela de auditoria parcial foi introduzida nesta entrega.

**Passo manual pós-merge:** executar as consultas agregadas acima, revisar qualquer associação potencial com o mantenedor, e executar a matriz de testes RLS com dados sintéticos antes de qualquer convite real. Não convidar usuários reais antes dessa verificação.
