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

As integrações com Trello, Google Calendar e Google Drive estão desativadas. A geração de atas usa Azure OpenAI e salva o conteúdo no Meeting Hub; o Telegram continua disponível para vinculação e notificações.

## Login demo

A autenticação atual usa Supabase Auth com verificação por email.

## Convites e confirmação de e-mail

Os convites têm validade padrão de 7 dias, configurável pelo administrador; a expiração,
revogação, uso e compatibilidade com o e-mail são verificados no servidor ao aceitar.
Na mesma aba, o convite pendente fica no `sessionStorage` até ser aceito ou a aba
ser encerrada; a query é removida da URL após o armazenamento. Se o armazenamento
estiver indisponível, a query é mantida para não interromper o fluxo.

**Aceite de risco residual:** o link de confirmação enviado pelo Supabase conserva
`invite` na query para funcionar também em outra aba ou navegador, onde o armazenamento
da aba original não está disponível. O link original e a rota de aceite também contêm
o token no caminho. URLs podem ser registradas ou compartilhadas antes da limpeza;
devem ser tratadas como confidenciais. A limpeza não apaga registros anteriores e o
`sessionStorage` continua acessível a scripts da mesma origem.
