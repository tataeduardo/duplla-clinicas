# Fundação de Autenticação — Painel ↔ Backend

## Contexto

Primeiro sub-projeto da integração entre o Painel do Dono (Next.js, 7
telas hoje 100% mockadas) e o backend (`/server`, Express + Postgres,
schema pronto mas sem lógica de agente nem autenticação). Sem
autenticação real, nenhuma outra tela pode consumir dados reais — toda
rota do backend precisa saber "qual clínica é essa requisição", e hoje
isso só existe como um atalho de teste (header `x-clinica-id` lido
direto, sem verificação nenhuma).

## Escopo

- Login real (e-mail + senha) contra uma clínica seedada no banco.
- Sessão via JWT em cookie `httpOnly`.
- Proxy do painel para o backend via Next.js rewrites (sem CORS).
- Logout.
- Guarda de rota no painel (redirect para `/login` sem sessão).

Fora de escopo: cadastro de clínica nova (signup), recuperação de
senha, qualquer dado real além da própria autenticação — as demais
telas continuam mockadas até seus próprios ciclos de integração.

## Arquitetura

**Schema:** `db/migrations/0002_auth.sql` adiciona `email TEXT UNIQUE`
e `password_hash TEXT` (ambas anuláveis, para não quebrar linhas de
teste já existentes na tabela `clinicas`) via `ALTER TABLE`.

**Seed:** `server/src/db/seed.ts` (script TypeScript, não migration SQL
— precisa da lib de hash) cria ou atualiza (`ON CONFLICT (email) DO
UPDATE`) uma clínica de desenvolvimento com e-mail/senha conhecidos,
hasheando a senha com `bcryptjs` em tempo de execução. Rodado via
`pnpm seed` (novo script em `server/package.json`).

**Backend:**
- `POST /auth/login` — recebe `{ email, senha }`; busca a clínica pelo
  e-mail; se `password_hash` for nulo ou a senha não bater
  (`bcryptjs.compare`), `401`; se bater, assina um JWT
  (`{ clinicaId }`, `jsonwebtoken`, expira em 7 dias) e devolve num
  cookie `httpOnly`, `sameSite=lax`, `secure` condicionado a
  `NODE_ENV === "production"`.
- `POST /auth/logout` — limpa o cookie.
- `requireAuth` (nova middleware, em `server/src/middleware/require-auth.ts`)
  — lê o cookie da sessão, verifica assinatura/expiração do JWT via
  `jsonwebtoken`, seta `req.clinicaId` a partir do payload. Sem cookie
  válido, `401`. Substitui o `resolveTenant` atual (header
  `x-clinica-id`) nas rotas de `/painel/*`.
- `GET /painel/me` (rota já existente, hoje um stub que só ecoa
  `clinicaId`) passa a devolver os dados reais da clínica logada
  (`id`, `nome`, `email`) — usada pelo painel para checar se a sessão
  ainda é válida e popular o nome na topbar.
- Nova dependência: `cookie-parser` (ler `req.cookies` no Express).

**Painel:**
- `next.config.ts` ganha `rewrites()` encaminhando `/api/*` para o
  Express (`http://localhost:<PORT_DO_SERVER>/*`) — o navegador só
  fala com a própria origem do Next.js, sem CORS nem cookie
  cross-site.
- `LoginForm` deixa de navegar direto para `/dashboard`: faz
  `POST /api/auth/login`, mostra toast de erro em credenciais
  inválidas, só navega em caso de sucesso.
- `middleware.ts` (raiz do projeto Next.js) verifica só a **presença**
  do cookie de sessão (não a assinatura — isso é responsabilidade do
  Express a cada request) e redireciona para `/login` quem tentar
  acessar qualquer rota do painel sem cookie.
- `Topbar` ganha um botão de logout (hoje só mostra um nome de clínica
  fixo mockado) — chama `POST /api/auth/logout` e redireciona para
  `/login`.

## Variáveis de ambiente

- `server/.env.example` ganha `JWT_SECRET`.
- `painel/README.md` documenta o e-mail/senha da clínica de
  desenvolvimento (gerados pelo seed) e o comando `pnpm seed`.

## Verificação

Sem testes automatizados — mesmo padrão do resto do projeto.
Verificação manual: subir Postgres via Docker, rodar migrations, rodar
`pnpm seed`, fazer login com a clínica seedada pelo painel, confirmar
que rotas do painel redirecionam para `/login` sem sessão, testar
logout.
