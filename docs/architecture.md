# Arquitetura — Duplla Clínicas

## Visão geral

SaaS multi-tenant de agente de IA para atendimento via WhatsApp, atendendo
múltiplas clínicas (odontológicas, estéticas, etc.) a partir de uma única
instância de API e banco de dados.

## Multi-tenancy

Shared schema: todas as tabelas dependentes (`base_conhecimento`, `leads`,
`conversas`, `agendamentos`) carregam uma coluna `clinica_id` (FK para
`clinicas.id`). O isolamento entre clínicas é reforçado em duas camadas:

1. Toda query da aplicação filtra explicitamente por `clinica_id`.
2. Row Level Security (RLS) no Postgres, com `FORCE ROW LEVEL SECURITY`,
   usando a variável de sessão `app.clinica_id` como policy.

## Componentes

- **`/server`** — API Express/TypeScript. Recebe webhooks do WhatsApp,
  expõe rotas para o painel do dono, e (futuramente) roda a lógica do
  agente de IA via SDK da Anthropic.
- **`/db/migrations`** — schema do Postgres em SQL puro, aplicado por um
  runner simples (`server/src/db/migrate.ts`) que registra o progresso na
  tabela `_migrations`.
- **`/painel`** — frontend do Painel do Dono. Ainda não implementado.

## Acesso a dados

Drizzle ORM (`drizzle-orm/node-postgres`) é usado no `/server` para queries
tipadas. O schema Drizzle (`server/src/db/schema.ts`) espelha manualmente o
schema aplicado pelas migrations SQL — não é gerado por uma ferramenta de
ORM, para manter o DDL auditável e sob controle total (importante para RLS).

## Fora de escopo nesta etapa

Lógica de negócio do agente de IA, integração real com a API do WhatsApp, e
qualquer implementação do painel além da estrutura de pastas.
