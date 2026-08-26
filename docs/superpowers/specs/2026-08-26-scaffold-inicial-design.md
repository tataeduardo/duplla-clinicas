# Duplla Clínicas — Scaffold Inicial

## Contexto

SaaS multi-tenant de agente de IA para atendimento via WhatsApp, voltado a
clínicas (odontológicas, estéticas, etc.). Este documento cobre apenas a
**estrutura inicial** do projeto: pastas, configuração de banco, boilerplate
do servidor e schema de dados — sem lógica de negócio do agente ainda.

## Decisões

- **Stack:** Node.js + Express + TypeScript (ESM), PostgreSQL via Docker,
  pnpm como gerenciador de pacotes, SDK oficial `@anthropic-ai/sdk`.
- **Multi-tenancy:** shared schema. Toda tabela dependente carrega
  `clinica_id` (FK para `clinicas.id`). Isolamento reforçado com Postgres
  Row Level Security (RLS) por `clinica_id`, além do filtro explícito em
  toda query da aplicação.
- **Acesso a dados:** Drizzle ORM no `/server` para queries tipadas
  (incluindo raw SQL quando necessário), mas as migrations do schema são
  **arquivos SQL puros** versionados em `/db/migrations` — não geradas por
  Drizzle Kit. O schema TypeScript do Drizzle (`server/src/db/schema.ts`)
  espelha manualmente o schema aplicado pelas migrations. Justificativa:
  SQL auditável e sob controle total, e RLS/DDL fica mais previsível fora
  do gerador de um ORM.
- **Migrations:** arquivos numerados (`0001_init.sql`, `0002_...sql`)
  aplicados em ordem por um script simples de runner (ex: `node-pg-migrate`
  ou script custom que lê `/db/migrations` e aplica o que falta, guardando
  o estado numa tabela `_migrations`).

## Estrutura de pastas

```
duplla-clinicas/
  docker-compose.yml
  README.md
  .env.example (raiz, referenciado pelo docker-compose)
  server/
    package.json
    tsconfig.json
    .env.example
    src/
      index.ts
      routes/
        webhook.ts       # webhook do WhatsApp
        painel.ts        # rotas para o futuro painel do dono
      db/
        client.ts         # conexão Drizzle + pool pg
        schema.ts          # schema Drizzle espelhando as migrations
      agent/
        anthropic.ts       # client do SDK Anthropic
      middleware/
        tenant.ts          # resolução de clinica_id a partir da requisição
        error-handler.ts
  db/
    migrations/
      0001_init.sql
  painel/
    .gitkeep
    README.md             # placeholder explicando que o frontend virá depois
  docs/
    architecture.md
    prompt-esqueleto.md
```

## Schema inicial (`0001_init.sql`)

Tabelas, todas com `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`,
`created_at TIMESTAMPTZ DEFAULT now()`, `updated_at TIMESTAMPTZ DEFAULT now()`:

- **clinicas** — tenant raiz.
  `nome TEXT NOT NULL`, `tipo TEXT` (odonto/estética/outro),
  `telefone_whatsapp TEXT UNIQUE`, `prompt_customizado TEXT`,
  `horario_funcionamento JSONB`, `ativo BOOLEAN DEFAULT true`.

- **base_conhecimento** — contexto/FAQ usado pelo agente (RAG simples).
  `clinica_id UUID REFERENCES clinicas(id)`, `titulo TEXT NOT NULL`,
  `conteudo TEXT NOT NULL`, `tags TEXT[]`.

- **leads** — contatos que chegaram via WhatsApp.
  `clinica_id UUID REFERENCES clinicas(id)`, `telefone TEXT NOT NULL`,
  `nome TEXT`, `status TEXT DEFAULT 'novo'` (novo/qualificado/convertido),
  `origem TEXT`. Unique `(clinica_id, telefone)`.

- **conversas** — histórico de mensagens por lead.
  `clinica_id UUID REFERENCES clinicas(id)`,
  `lead_id UUID REFERENCES leads(id)`,
  `papel TEXT NOT NULL` (`user` | `assistant`), `conteudo TEXT NOT NULL`.

- **agendamentos** — compromissos marcados pelo agente.
  `clinica_id UUID REFERENCES clinicas(id)`,
  `lead_id UUID REFERENCES leads(id)`, `data_hora TIMESTAMPTZ NOT NULL`,
  `status TEXT DEFAULT 'confirmado'` (confirmado/cancelado/concluído),
  `observacoes TEXT`.

Índices em todo `clinica_id`, e RLS habilitado nas 4 tabelas dependentes
com policy baseada em uma variável de sessão Postgres
(`current_setting('app.clinica_id')`) setada pelo middleware de tenant a
cada requisição.

## docker-compose.yml

Serviço único `postgres` (imagem `postgres:16-alpine`), volume nomeado
persistente, variáveis vindas do `.env` da raiz
(`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, porta mapeada
configurável via `POSTGRES_PORT`).

## `/server/.env.example`

```
DATABASE_URL=postgres://user:password@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
PORT=3000
```

## Fora de escopo (explicitamente adiado)

- Lógica do agente de IA (prompts, tool use, RAG de verdade).
- Autenticação/autorização do painel do dono.
- Qualquer implementação em `/painel` além do placeholder.
- Integração real com a API do WhatsApp (só o shape do webhook).

## Testes

Scaffold apenas — sem testes automatizados nesta etapa além de um smoke
check manual: `docker-compose up`, rodar as migrations, subir o servidor e
confirmar que `GET /health` (ou rota equivalente) responde 200.
