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
