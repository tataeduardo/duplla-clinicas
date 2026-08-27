# Arquitetura — Duplla Clínicas

## Visão geral

SaaS multi-tenant de agente de IA para atendimento via WhatsApp, atendendo
múltiplas clínicas (odontológicas, estéticas, etc.) a partir de uma única
instância de API e banco de dados.

## Multi-tenancy

Shared schema: todas as tabelas dependentes (`base_conhecimento`, `leads`,
`conversas`, `agendamentos`) carregam uma coluna `clinica_id` (FK para
`clinicas.id`).

Hoje a única proteção ativa é o filtro explícito por `clinica_id` em toda
query da aplicação. As migrations (`db/migrations/0001_init.sql`) já criam
policies de Row Level Security com `FORCE ROW LEVEL SECURITY` sobre as 4
tabelas dependentes, checando a variável de sessão `app.clinica_id` — mas
essa camada ainda **não está em vigor**: nada no código executa
`SET app.clinica_id`, e a aplicação conecta ao Postgres como o superusuário
criado pela imagem oficial (`POSTGRES_USER`), que sempre ignora RLS mesmo
com `FORCE ROW LEVEL SECURITY`. Ou seja, as policies existem no schema mas
hoje são uma casca SQL inerte.

Isso não é um problema ativo agora porque nenhuma rota do scaffold consulta
ainda `leads`, `conversas`, `agendamentos` ou `base_conhecimento` — essa
lógica de negócio está fora do escopo desta etapa. Mas antes de qualquer
código de negócio real (lógica do agente) passar a ler/escrever nessas
tabelas, é preciso:

1. Criar uma role de aplicação no Postgres sem privilégio de superusuário
   (a conexão atual usa o superusuário, que ignora RLS por definição).
2. Fazer o código rodar cada requisição numa transação que executa
   `SET LOCAL app.clinica_id = '<uuid>'` antes de qualquer query nas tabelas
   dependentes, usando a role de aplicação.

Sem isso, o isolamento entre clínicas depende inteiramente da disciplina de
sempre incluir `WHERE clinica_id = ?` manualmente em cada query — sem uma
segunda linha de defesa no banco.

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
