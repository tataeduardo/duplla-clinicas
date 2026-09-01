# Arquitetura — Duplla Clínicas

## Visão geral

SaaS multi-tenant de agente de IA para atendimento via WhatsApp, atendendo
múltiplas clínicas (odontológicas, estéticas, etc.) a partir de uma única
instância de API e banco de dados.

## Multi-tenancy

Shared schema: todas as tabelas dependentes (`base_conhecimento`, `leads`,
`conversas`, `agendamentos`) carregam uma coluna `clinica_id` (FK para
`clinicas.id`).

O isolamento entre clínicas tem duas camadas: o filtro explícito por
`clinica_id` em toda query da aplicação, e Row Level Security no
Postgres (`db/migrations/0001_init.sql`, com `FORCE ROW LEVEL SECURITY`
sobre as 4 tabelas dependentes) como segunda linha de defesa.

A partir de `db/migrations/0003_rls_role.sql`, essa segunda camada está
ativa: a aplicação conecta ao Postgres como a role `duplla_app` (sem
privilégio de superusuário, sem `BYPASSRLS`), definida via
`APP_DATABASE_URL`. Cada requisição autenticada que consulta as
tabelas protegidas roda dentro de `withClinicaContext`
(`server/src/db/tenant-context.ts`), que abre uma transação e executa
`SELECT set_config('app.clinica_id', '<uuid>', true)` antes de
qualquer query — usando `set_config` em vez de `SET LOCAL` diretamente
porque `SET` não aceita parâmetro (`$1`) na sintaxe do Postgres. O
`DATABASE_URL` (superusuário) continua existindo, mas passa a ser
usado apenas por `server/src/db/migrate.ts`, para aplicar migrations.

`server/src/db/seed.ts` também roda a inserção de dados de negócio sob
a role restrita, o que faz `pnpm seed` funcionar como um teste real de
que o RLS está corretamente configurado — se a policy estivesse
errada, o seed falharia na hora.

Se uma tabela nova precisar do mesmo isolamento por clínica no futuro,
são necessários 3 passos na migration que a criar — esquecer o (a)
falha alto e na hora ("permission denied"), mas esquecer (b) ou (c)
deixa a tabela silenciosamente fora da proteção de RLS:

1. `GRANT SELECT, INSERT, UPDATE, DELETE ON <tabela> TO duplla_app;`
2. `ALTER TABLE <tabela> ENABLE ROW LEVEL SECURITY;` e
   `ALTER TABLE <tabela> FORCE ROW LEVEL SECURITY;`
3. `CREATE POLICY tenant_isolation ON <tabela> USING (clinica_id = current_setting('app.clinica_id', true)::uuid);`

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
