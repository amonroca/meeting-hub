# Meeting Agenda Generator

Boilerplate frontend moderno em React + Vite com autenticação, rotas protegidas e menu lateral responsivo.

## Stack

- React + Vite
- React Router
- Context API para autenticação
- Material UI para interface

## Páginas

- Login
- Dashboard
- Atas
- Configurações

## Estrutura

```bash
src/
  components/
  context/
  hooks/
  layouts/
  pages/
  routes/
```

## Como rodar

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

As integrações com Trello, Google Calendar e Google Drive estão desativadas. A geração de atas usa Azure OpenAI e salva o conteúdo no Meeting Hub; o Telegram continua disponível para vinculação e notificações. O endpoint de Azure Speech deve usar HTTPS em um host terminado em `.api.cognitive.microsoft.com` ou `.cognitiveservices.azure.com`; um endpoint customizado fora desses sufixos precisa da confirmação do proprietário antes da configuração.

## Login demo

A autenticação atual usa Supabase Auth com verificação por email.

## Convites e confirmação de e-mail

Os convites têm validade padrão de 7 dias, configurável pelo administrador; a expiração,
revogação, uso e compatibilidade com o e-mail são verificados no servidor ao aceitar.
Na mesma aba, o convite pendente fica no `sessionStorage` até ser aceito ou a aba
ser encerrada; a query é removida da URL após o armazenamento. Se o armazenamento
estiver indisponível, a query é mantida para não interromper o fluxo.

O link de confirmação enviado pelo Supabase também pode preservar `invite` na query
para funcionar em outra aba ou navegador, onde o `sessionStorage` da aba original não
está disponível. Convites pendentes devem ser tratados como confidenciais e podem ser
descartados pela tela de convite sem afetar convites confirmados em outras abas.
