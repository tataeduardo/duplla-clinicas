# Duplla Clínicas

SaaS multi-tenant de agente de IA para atendimento via WhatsApp, voltado a
clínicas (odontológicas, estéticas, etc.).

## Stack

- Node.js + Express + TypeScript (ESM)
- PostgreSQL (via Docker)
- Drizzle ORM (`drizzle-orm/node-postgres`)
- SDK oficial da Anthropic (`@anthropic-ai/sdk`)
- pnpm

## Estrutura

```
server/          API principal (webhook do WhatsApp, rotas do painel, agente de IA)
db/migrations/   Schema do Postgres em SQL puro
painel/          Placeholder do frontend do Painel do Dono (não implementado)
docs/            Documentação de arquitetura e do prompt do agente
docker-compose.yml
```

Veja `docs/architecture.md` para detalhes de arquitetura (multi-tenancy, RLS,
acesso a dados).

## Subindo o ambiente

1. **Banco de dados**

   ```bash
   cp .env.example .env
   docker compose up -d
   ```

2. **Servidor**

   ```bash
   cd server
   cp .env.example .env   # ajuste DATABASE_URL / ANTHROPIC_API_KEY / WHATSAPP_* conforme necessário
   pnpm install
   pnpm migrate            # aplica db/migrations em ordem
   pnpm dev                # inicia a API em modo watch (padrão: http://localhost:3000)
   ```

3. **Verificar**

   ```bash
   curl http://localhost:3000/health
   ```

   Deve retornar `{"status":"ok"}`.

## Scripts do `/server`

- `pnpm dev` — inicia a API em modo watch (`tsx`).
- `pnpm build` — compila TypeScript para `dist/`.
- `pnpm start` — roda a versão compilada (`dist/index.js`).
- `pnpm migrate` — aplica migrations pendentes de `db/migrations`.
- `pnpm typecheck` — checagem de tipos sem emitir arquivos.
