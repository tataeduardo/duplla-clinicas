# Ativação do RLS (Row Level Security)

## Contexto

As migrations (`db/migrations/0001_init.sql`) já criam policies de RLS
com `FORCE ROW LEVEL SECURITY` sobre `base_conhecimento`, `leads`,
`conversas` e `agendamentos`, checando `current_setting('app.clinica_id')`.
Essa camada nunca entrou em vigor: a aplicação conecta ao Postgres como
o superusuário criado pela imagem oficial, que ignora RLS por
definição, e nenhum código executa `SET app.clinica_id`. Isso está
documentado honestamente em `docs/architecture.md` desde o scaffold
original, e foi sinalizado como risco crescente nas revisões finais
dos dois últimos ciclos (Dashboard e Agenda com Dados Reais), que já
adicionaram consultas e escritas reais dependendo apenas do filtro
manual `WHERE clinica_id = ?` em cada query — sem uma segunda linha de
defesa no banco.

Este ciclo ativa essa camada de verdade.

## Escopo

- Criar uma role de aplicação no Postgres (`duplla_app`) sem privilégio
  de superusuário e sem `BYPASSRLS`.
- Trocar a conexão da aplicação (rotas do backend e `seed.ts`) para
  essa role.
- Fazer cada requisição autenticada (e o seed) definir
  `app.clinica_id` antes de consultar as 4 tabelas protegidas.
- Atualizar a documentação (`docs/architecture.md`, `server/README.md`)
  para refletir que o RLS está ativo.

Fora de escopo: remover o filtro explícito `WHERE clinica_id = ?` já
existente em cada query (continua existindo — RLS é a segunda camada
de defesa, não substitui a primeira); contas/roles de usuário
separadas por funcionário; qualquer decisão de hospedagem/deploy
(adiada anteriormente pelo usuário).

## Nova role e credenciais

`db/migrations/0003_rls_role.sql` (nova migration):

```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'duplla_app') THEN
    CREATE ROLE duplla_app LOGIN PASSWORD 'duplla_app_dev_password';
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON base_conhecimento TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON leads TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON conversas TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON agendamentos TO duplla_app;
GRANT SELECT, INSERT, UPDATE ON clinicas TO duplla_app;
GRANT USAGE ON SCHEMA public TO duplla_app;
```

A senha `'duplla_app_dev_password'` é um valor de desenvolvimento,
commitado por conveniência local — mesmo espírito do
`JWT_SECRET=troque_por_um_valor_aleatorio_longo` já usado no
`.env.example`. Documentado como "trocar antes de qualquer ambiente
real" em `server/README.md`.

`.env.example` ganha uma nova variável:

```
APP_DATABASE_URL=postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas
```

`DATABASE_URL` continua existindo e apontando para o superusuário —
passa a ser usada **apenas** por `server/src/db/migrate.ts` (que já
abre sua própria `Pool` independente do `db/client.ts`, sem mudança
necessária ali).

`server/src/db/client.ts` passa a conectar usando `APP_DATABASE_URL`:

```ts
export const pool = new Pool({ connectionString: process.env.APP_DATABASE_URL });
```

Isso coloca o `db`/`pool` compartilhados — usados por todas as rotas e
pelo `seed.ts` — sob a role restrita.

## Mecanismo de `app.clinica_id` por requisição

`server/src/db/tenant-context.ts` (novo):

```ts
import { sql } from "drizzle-orm";
import { db } from "./client.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function withClinicaContext<T>(
  clinicaId: string,
  callback: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.clinica_id', ${clinicaId}, true)`);
    return callback(tx);
  });
}

export type { Tx };
```

`set_config('app.clinica_id', valor, true)` é usado em vez de
`SET LOCAL app.clinica_id = ...` porque `SET` não aceita parâmetro
(`$1`) na sintaxe do Postgres — `set_config` é uma função regular e
aceita parâmetro normalmente, evitando qualquer interpolação manual de
string na variável de sessão. O terceiro argumento (`true`) equivale a
`LOCAL`: o valor vale só para a transação corrente.

Cada rota que toca as 4 tabelas protegidas passa a rodar suas queries
dentro de `withClinicaContext(req.clinicaId, (tx) => { ... })`, usando
`tx` (que tem a mesma API do `db` normal) em vez do `db` global.

## Onde aplicar

- **`server/src/routes/leads.ts`** — a rota `GET /` passa a rodar
  dentro de `withClinicaContext`.
- **`server/src/routes/agendamentos.ts`** — as 3 rotas (`GET`, `POST`,
  `PATCH`) passam a rodar dentro de `withClinicaContext`. O `POST`
  (que hoje faz duas escritas sequenciais — lead novo + agendamento —
  sem transação) ganha atomicidade como efeito colateral, já que passa
  a rodar dentro da mesma transação.
- **`server/src/services/dashboard.ts`** — `getDashboardData` e todas
  as funções internas (`contarConversasAtivas`,
  `contarAgendamentosNoDia`, `contarNovosLeads`,
  `calcularTaxaConversao`, `montarFunil`, `montarAgendamentosSemana`)
  passam a receber `tx: Tx` como primeiro parâmetro em vez de importar
  o `db` global.
- **`server/src/routes/painel.ts`** — a rota `/dashboard` chama
  `withClinicaContext(req.clinicaId, (tx) => getDashboardData(tx, req.clinicaId))`.
  A rota `/me` (só consulta `clinicas`, tabela sem RLS) não muda.
- **`server/src/db/seed.ts`** — a inserção de leads/conversas/
  agendamentos em `seedDadosDeExemplo` passa a rodar dentro de
  `withClinicaContext(clinicaId, ...)`. Isso faz `pnpm seed` também
  comprovar que o RLS está funcionando de ponta a ponta: se a policy
  estiver errada, o seed falha na hora em vez de falhar silenciosamente
  só quando alguém logar no painel.

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos (o painel não muda nada nesta etapa, mas entra no gate por
consistência com os ciclos anteriores). Verificação manual (depende de
Docker, adiada para o usuário):

1. Rodar as migrations (incluindo a nova `0003_rls_role.sql`).
2. Rodar `pnpm seed` — deve funcionar sem erro, agora sob a role
   restrita.
3. Subir backend e painel, logar, confirmar que Dashboard e Agenda
   continuam mostrando os dados certos (nada quebrou visualmente).
4. Teste negativo de isolamento: conectar via `psql` como `duplla_app`,
   rodar `SELECT set_config('app.clinica_id', '<uuid de outra clínica ou aleatório>', true);`
   seguido de `SELECT * FROM leads;` e confirmar que retorna zero
   linhas — prova de que o isolamento realmente depende do RLS, não só
   da disciplina de sempre incluir `WHERE clinica_id = ?`.
