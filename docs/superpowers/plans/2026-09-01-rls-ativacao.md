# Ativação do RLS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ativar de verdade o Row Level Security que hoje existe só no schema (policies inertes, conexão via superusuário) — criar uma role restrita para a aplicação e fazer cada requisição autenticada definir `app.clinica_id` antes de tocar nas tabelas protegidas.

**Architecture:** Nova migration cria a role `duplla_app` (sem bypass de RLS) com os grants necessários. A aplicação passa a conectar como essa role (`APP_DATABASE_URL`, separada de `DATABASE_URL`, que fica só para migrations). Um novo helper `withClinicaContext` abre uma transação Drizzle, define `app.clinica_id` via `set_config`, e entrega um `tx` para as queries do handler. Todas as rotas e o `seed.ts` que tocam `leads`/`conversas`/`agendamentos`/`base_conhecimento` passam a usar esse helper.

**Tech Stack:** Express, Drizzle ORM (`drizzle-orm/node-postgres`), PostgreSQL (Row Level Security), TypeScript.

**Spec:** `docs/superpowers/specs/2026-09-01-rls-ativacao-design.md`

## Global Constraints

- O filtro explícito `WHERE clinica_id = ?` já existente em cada query continua existindo — RLS é a segunda camada de defesa, não substitui a primeira.
- A role `duplla_app` NÃO pode ter `SUPERUSER` nem `BYPASSRLS` (ambos ausentes por padrão em `CREATE ROLE`, então basta não concedê-los).
- `DATABASE_URL` (superusuário) passa a ser usada **apenas** por `server/src/db/migrate.ts`. Todo o resto (rotas, `seed.ts`) usa `APP_DATABASE_URL` (role `duplla_app`), via `server/src/db/client.ts`.
- `SET LOCAL app.clinica_id = ...` não é usado diretamente porque `SET` não aceita parâmetro (`$1`) na sintaxe do Postgres — usar sempre `SELECT set_config('app.clinica_id', $1, true)`.
- Toda query contra `leads`, `conversas`, `agendamentos` ou `base_conhecimento` (leitura ou escrita) deve rodar dentro de `withClinicaContext`. Queries contra `clinicas` (sem RLS) continuam usando o `db` global normalmente.
- Sem testes automatizados neste projeto — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual (Docker) deferida ao usuário, incluindo um teste negativo de isolamento via `psql`.
- Nenhuma mudança de lógica de negócio/validação — os handlers continuam validando e respondendo exatamente como antes; a única mudança é trocar `db` por `tx` (obtido de `withClinicaContext`) nas queries das tabelas protegidas.

---

### Task 1: Role restrita, `APP_DATABASE_URL` e conexão da aplicação

**Files:**
- Create: `db/migrations/0003_rls_role.sql`
- Modify: `server/src/db/client.ts`
- Modify: `server/.env.example`

**Interfaces:**
- Produces: variável de ambiente `APP_DATABASE_URL`, consumida por `server/src/db/client.ts` (e, transitivamente, por tudo que importa `db`/`pool` de lá).

**Conteúdo atual de `server/src/db/client.ts` (para referência do diff):**

```ts
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL não configurada");
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });
```

**Conteúdo atual de `server/.env.example` (para referência do diff):**

```
DATABASE_URL=postgres://duplla:change_me@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
JWT_SECRET=troque_por_um_valor_aleatorio_longo
PORT=3333
```

- [ ] **Step 1: Criar `db/migrations/0003_rls_role.sql` com o conteúdo completo abaixo**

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

Note: `duplla_app_dev_password` é um valor de desenvolvimento, no mesmo espírito do `JWT_SECRET=troque_por_um_valor_aleatorio_longo` já usado no `.env.example` — não é um segredo de produção, é documentado como valor a trocar antes de qualquer ambiente real (isso é feito na Task 6).

- [ ] **Step 2: Atualizar `server/src/db/client.ts`**

Substituir o conteúdo completo por:

```ts
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

if (!process.env.APP_DATABASE_URL) {
  throw new Error("APP_DATABASE_URL não configurada");
}

export const pool = new Pool({ connectionString: process.env.APP_DATABASE_URL });
export const db = drizzle(pool, { schema });
```

- [ ] **Step 3: Atualizar `server/.env.example`**

Substituir o conteúdo completo por:

```
DATABASE_URL=postgres://duplla:change_me@localhost:5432/duplla_clinicas
APP_DATABASE_URL=postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
JWT_SECRET=troque_por_um_valor_aleatorio_longo
PORT=3333
```

- [ ] **Step 4: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo. (`server/src/db/migrate.ts` continua usando `DATABASE_URL` diretamente, sem depender de `client.ts` — não deveria ser afetado por essa mudança.)

- [ ] **Step 5: Commit**

```bash
git add db/migrations/0003_rls_role.sql server/src/db/client.ts server/.env.example
git commit -m "feat: criar role restrita duplla_app e trocar conexao da aplicacao para ela"
```

---

### Task 2: Helper `withClinicaContext`

**Files:**
- Create: `server/src/db/tenant-context.ts`

**Interfaces:**
- Consumes: `db` de `server/src/db/client.js`; `schema` de `server/src/db/schema.js`.
- Produces: `withClinicaContext<T>(clinicaId: string, callback: (tx: Tx) => Promise<T>): Promise<T>` e o tipo `Tx`, ambos exportados de `server/src/db/tenant-context.ts`, consumidos pelas Tasks 3, 4 e 5.

- [ ] **Step 1: Criar `server/src/db/tenant-context.ts` com o conteúdo completo abaixo**

```ts
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { db } from "./client.js";
import type * as schema from "./schema.js";

export type Tx = NodePgDatabase<typeof schema>;

export async function withClinicaContext<T>(
  clinicaId: string,
  callback: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.clinica_id', ${clinicaId}, true)`);
    return callback(tx);
  });
}
```

`set_config('app.clinica_id', valor, true)` é usado em vez de `SET LOCAL app.clinica_id = ...` porque `SET` não aceita parâmetro (`$1`) na sintaxe do Postgres — `set_config` é uma função regular e aceita parâmetro normalmente. O terceiro argumento (`true`) equivale a `LOCAL`: o valor vale só para a transação corrente.

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

Se o typecheck reclamar que o `tx` que `db.transaction` realmente entrega ao callback não é atribuível ao tipo `Tx` (`NodePgDatabase<typeof schema>`), ajuste APENAS a definição do tipo `Tx` para bater com o que `db.transaction` de fato aceita (inspecione a definição de tipos instalada em `server/node_modules/drizzle-orm/node-postgres/`), mantendo a lógica de `withClinicaContext` idêntica — não mude o comportamento em runtime, só a anotação de tipo. Documente qualquer ajuste desse tipo no relatório.

- [ ] **Step 3: Commit**

```bash
git add server/src/db/tenant-context.ts
git commit -m "feat: adicionar helper withClinicaContext para RLS por requisicao"
```

---

### Task 3: Aplicar `withClinicaContext` em `leads.ts` e `agendamentos.ts`

**Files:**
- Modify: `server/src/routes/leads.ts`
- Modify: `server/src/routes/agendamentos.ts`

**Interfaces:**
- Consumes: `withClinicaContext`, `type Tx` de `../db/tenant-context.js` (Task 2).

Os dois arquivos recebem a mesma mudança de forma (envolver as queries existentes em `withClinicaContext`, usando `tx` em vez de `db`), por isso formam uma única task.

**Conteúdo atual de `server/src/routes/leads.ts` (para referência do diff):**

```ts
import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { leads } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";

export const leadsRouter = Router();

leadsRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const linhas = await db
      .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone })
      .from(leads)
      .where(eq(leads.clinicaId, req.clinicaId))
      .orderBy(asc(leads.nome));

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});
```

**Conteúdo atual de `server/src/routes/agendamentos.ts` (para referência do diff):**

```ts
import { Router } from "express";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "../db/client.js";
import { agendamentos, leads } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

agendamentosRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const mes = req.query.mes;
    if (typeof mes !== "string" || !REGEX_MES.test(mes)) {
      res.status(400).json({ error: "Parâmetro 'mes' inválido, use o formato YYYY-MM" });
      return;
    }

    const [anoStr, mesStr] = mes.split("-");
    const ano = Number(anoStr);
    const mesIndice = Number(mesStr) - 1;
    const primeiroDiaMes = new Date(ano, mesIndice, 1);
    const diaSemanaInicio = primeiroDiaMes.getDay();
    const inicioGrade = new Date(ano, mesIndice, 1 - diaSemanaInicio);
    const fimGrade = new Date(inicioGrade);
    fimGrade.setDate(inicioGrade.getDate() + 42);

    const linhas = await db
      .select({
        id: agendamentos.id,
        leadId: agendamentos.leadId,
        leadNome: leads.nome,
        observacoes: agendamentos.observacoes,
        dataHora: agendamentos.dataHora,
        status: agendamentos.status,
      })
      .from(agendamentos)
      .innerJoin(leads, eq(agendamentos.leadId, leads.id))
      .where(
        and(
          eq(agendamentos.clinicaId, req.clinicaId),
          gte(agendamentos.dataHora, inicioGrade),
          lt(agendamentos.dataHora, fimGrade),
        ),
      )
      .orderBy(asc(agendamentos.dataHora));

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const { leadId, leadNovo, dataHora, observacoes } = req.body ?? {};

    if (!dataHora || typeof dataHora !== "string") {
      res.status(400).json({ error: "Campo 'dataHora' é obrigatório" });
      return;
    }

    const dataHoraParsed = new Date(dataHora);
    if (Number.isNaN(dataHoraParsed.getTime())) {
      res.status(400).json({ error: "Campo 'dataHora' inválido" });
      return;
    }

    if (Boolean(leadId) === Boolean(leadNovo)) {
      res.status(400).json({ error: "Informe exatamente um de 'leadId' ou 'leadNovo'" });
      return;
    }

    let leadIdFinal: string;

    if (leadId) {
      if (typeof leadId !== "string") {
        res.status(400).json({ error: "Campo 'leadId' inválido" });
        return;
      }

      const [leadExistente] = await db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.id, leadId), eq(leads.clinicaId, req.clinicaId)));

      if (!leadExistente) {
        res.status(404).json({ error: "Lead não encontrado" });
        return;
      }

      leadIdFinal = leadExistente.id;
    } else {
      const nome = leadNovo?.nome;
      const telefone = leadNovo?.telefone;

      if (
        typeof nome !== "string" ||
        !nome.trim() ||
        typeof telefone !== "string" ||
        !telefone.trim()
      ) {
        res.status(400).json({ error: "'leadNovo' precisa de 'nome' e 'telefone'" });
        return;
      }

      const telefoneNormalizado = telefone.trim();

      const [leadExistentePorTelefone] = await db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.clinicaId, req.clinicaId), eq(leads.telefone, telefoneNormalizado)));

      if (leadExistentePorTelefone) {
        leadIdFinal = leadExistentePorTelefone.id;
      } else {
        const [leadCriado] = await db
          .insert(leads)
          .values({
            clinicaId: req.clinicaId,
            nome: nome.trim(),
            telefone: telefoneNormalizado,
            origem: "manual",
          })
          .returning({ id: leads.id });

        leadIdFinal = leadCriado.id;
      }
    }

    const [agendamentoCriado] = await db
      .insert(agendamentos)
      .values({
        clinicaId: req.clinicaId,
        leadId: leadIdFinal,
        dataHora: dataHoraParsed,
        observacoes: typeof observacoes === "string" ? observacoes : null,
        status: "confirmado",
      })
      .returning({ id: agendamentos.id });

    res.status(201).json({ id: agendamentoCriado.id });
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const { id } = req.params;
    const { dataHora, observacoes, status } = req.body ?? {};

    const atualizacoes: Partial<{
      dataHora: Date;
      observacoes: string | null;
      status: StatusAgendamento;
    }> = {};

    if (dataHora !== undefined) {
      if (typeof dataHora !== "string") {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      const dataHoraParsed = new Date(dataHora);
      if (Number.isNaN(dataHoraParsed.getTime())) {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      atualizacoes.dataHora = dataHoraParsed;
    }

    if (observacoes !== undefined) {
      if (observacoes !== null && typeof observacoes !== "string") {
        res.status(400).json({ error: "Campo 'observacoes' inválido" });
        return;
      }
      atualizacoes.observacoes = observacoes;
    }

    if (status !== undefined) {
      if (!isStatusValido(status)) {
        res.status(400).json({ error: "Campo 'status' inválido" });
        return;
      }
      atualizacoes.status = status;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const [agendamentoAtualizado] = await db
      .update(agendamentos)
      .set(atualizacoes)
      .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, req.clinicaId)))
      .returning({ id: agendamentos.id });

    if (!agendamentoAtualizado) {
      res.status(404).json({ error: "Agendamento não encontrado" });
      return;
    }

    res.json({ id: agendamentoAtualizado.id });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 1: Substituir `server/src/routes/leads.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { leads } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const leadsRouter = Router();

leadsRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone })
        .from(leads)
        .where(eq(leads.clinicaId, clinicaId))
        .orderBy(asc(leads.nome)),
    );

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Substituir `server/src/routes/agendamentos.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { agendamentos, leads } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

agendamentosRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const mes = req.query.mes;
    if (typeof mes !== "string" || !REGEX_MES.test(mes)) {
      res.status(400).json({ error: "Parâmetro 'mes' inválido, use o formato YYYY-MM" });
      return;
    }

    const [anoStr, mesStr] = mes.split("-");
    const ano = Number(anoStr);
    const mesIndice = Number(mesStr) - 1;
    const primeiroDiaMes = new Date(ano, mesIndice, 1);
    const diaSemanaInicio = primeiroDiaMes.getDay();
    const inicioGrade = new Date(ano, mesIndice, 1 - diaSemanaInicio);
    const fimGrade = new Date(inicioGrade);
    fimGrade.setDate(inicioGrade.getDate() + 42);

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({
          id: agendamentos.id,
          leadId: agendamentos.leadId,
          leadNome: leads.nome,
          observacoes: agendamentos.observacoes,
          dataHora: agendamentos.dataHora,
          status: agendamentos.status,
        })
        .from(agendamentos)
        .innerJoin(leads, eq(agendamentos.leadId, leads.id))
        .where(
          and(
            eq(agendamentos.clinicaId, clinicaId),
            gte(agendamentos.dataHora, inicioGrade),
            lt(agendamentos.dataHora, fimGrade),
          ),
        )
        .orderBy(asc(agendamentos.dataHora)),
    );

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { leadId, leadNovo, dataHora, observacoes } = req.body ?? {};

    if (!dataHora || typeof dataHora !== "string") {
      res.status(400).json({ error: "Campo 'dataHora' é obrigatório" });
      return;
    }

    const dataHoraParsed = new Date(dataHora);
    if (Number.isNaN(dataHoraParsed.getTime())) {
      res.status(400).json({ error: "Campo 'dataHora' inválido" });
      return;
    }

    if (Boolean(leadId) === Boolean(leadNovo)) {
      res.status(400).json({ error: "Informe exatamente um de 'leadId' ou 'leadNovo'" });
      return;
    }

    await withClinicaContext(clinicaId, async (tx) => {
      let leadIdFinal: string;

      if (leadId) {
        if (typeof leadId !== "string") {
          res.status(400).json({ error: "Campo 'leadId' inválido" });
          return;
        }

        const [leadExistente] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));

        if (!leadExistente) {
          res.status(404).json({ error: "Lead não encontrado" });
          return;
        }

        leadIdFinal = leadExistente.id;
      } else {
        const nome = leadNovo?.nome;
        const telefone = leadNovo?.telefone;

        if (
          typeof nome !== "string" ||
          !nome.trim() ||
          typeof telefone !== "string" ||
          !telefone.trim()
        ) {
          res.status(400).json({ error: "'leadNovo' precisa de 'nome' e 'telefone'" });
          return;
        }

        const telefoneNormalizado = telefone.trim();

        const [leadExistentePorTelefone] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.clinicaId, clinicaId), eq(leads.telefone, telefoneNormalizado)));

        if (leadExistentePorTelefone) {
          leadIdFinal = leadExistentePorTelefone.id;
        } else {
          const [leadCriado] = await tx
            .insert(leads)
            .values({
              clinicaId,
              nome: nome.trim(),
              telefone: telefoneNormalizado,
              origem: "manual",
            })
            .returning({ id: leads.id });

          leadIdFinal = leadCriado.id;
        }
      }

      const [agendamentoCriado] = await tx
        .insert(agendamentos)
        .values({
          clinicaId,
          leadId: leadIdFinal,
          dataHora: dataHoraParsed,
          observacoes: typeof observacoes === "string" ? observacoes : null,
          status: "confirmado",
        })
        .returning({ id: agendamentos.id });

      res.status(201).json({ id: agendamentoCriado.id });
    });
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { dataHora, observacoes, status } = req.body ?? {};

    const atualizacoes: Partial<{
      dataHora: Date;
      observacoes: string | null;
      status: StatusAgendamento;
    }> = {};

    if (dataHora !== undefined) {
      if (typeof dataHora !== "string") {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      const dataHoraParsed = new Date(dataHora);
      if (Number.isNaN(dataHoraParsed.getTime())) {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      atualizacoes.dataHora = dataHoraParsed;
    }

    if (observacoes !== undefined) {
      if (observacoes !== null && typeof observacoes !== "string") {
        res.status(400).json({ error: "Campo 'observacoes' inválido" });
        return;
      }
      atualizacoes.observacoes = observacoes;
    }

    if (status !== undefined) {
      if (!isStatusValido(status)) {
        res.status(400).json({ error: "Campo 'status' inválido" });
        return;
      }
      atualizacoes.status = status;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    await withClinicaContext(clinicaId, async (tx) => {
      const [agendamentoAtualizado] = await tx
        .update(agendamentos)
        .set(atualizacoes)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)))
        .returning({ id: agendamentos.id });

      if (!agendamentoAtualizado) {
        res.status(404).json({ error: "Agendamento não encontrado" });
        return;
      }

      res.json({ id: agendamentoAtualizado.id });
    });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/leads.ts server/src/routes/agendamentos.ts
git commit -m "feat: aplicar withClinicaContext nas rotas de leads e agendamentos"
```

---

### Task 4: Refatorar `services/dashboard.ts` para receber `tx`, aplicar em `painel.ts`

**Files:**
- Modify: `server/src/services/dashboard.ts`
- Modify: `server/src/routes/painel.ts`

**Interfaces:**
- Consumes: `withClinicaContext`, `type Tx` de `../db/tenant-context.js` (Task 2).
- Produces: `getDashboardData(tx: Tx, clinicaId: string): Promise<DashboardData>` (assinatura muda — antes era só `getDashboardData(clinicaId: string)`).

**Conteúdo atual de `server/src/services/dashboard.ts` (para referência do diff):**

```ts
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { agendamentos, conversas, leads } from "../db/schema.js";

export interface Tendencia {
  direction: "up" | "down";
  delta: number;
}

export interface SummaryMetricDTO {
  icon: "conversas" | "agendamentos" | "leads" | "conversao";
  label: string;
  value: number;
  format: "count" | "percent";
  trend: Tendencia;
}

export interface FunnelStageDTO {
  stage: string;
  value: number;
}

export interface AgendamentosDiaDTO {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetricDTO[];
  funil: FunnelStageDTO[];
  agendamentosSemana: AgendamentosDiaDTO[];
}

function calcularTendencia(atual: number, anterior: number): Tendencia {
  if (anterior === 0) {
    return { direction: atual > 0 ? "up" : "down", delta: atual > 0 ? 100 : 0 };
  }
  const deltaPercentual = Math.round(((atual - anterior) / anterior) * 100);
  return { direction: deltaPercentual >= 0 ? "up" : "down", delta: Math.abs(deltaPercentual) };
}

async function contarConversasAtivas(clinicaId: string, desde: Date, ate: Date): Promise<number> {
  const [{ total }] = await db
    .select({ total: sql<number>`count(distinct ${conversas.leadId})` })
    .from(conversas)
    .where(
      and(
        eq(conversas.clinicaId, clinicaId),
        gte(conversas.createdAt, desde),
        lt(conversas.createdAt, ate),
      ),
    );
  return Number(total);
}

async function contarAgendamentosNoDia(clinicaId: string, dia: Date): Promise<number> {
  const inicioDia = new Date(dia);
  inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(inicioDia);
  fimDia.setDate(fimDia.getDate() + 1);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, inicioDia),
        lt(agendamentos.dataHora, fimDia),
      ),
    );
  return Number(total);
}

async function contarNovosLeads(clinicaId: string, desde: Date, ate: Date): Promise<number> {
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));
  return Number(total);
}

async function calcularTaxaConversao(clinicaId: string, desde: Date, ate: Date): Promise<number> {
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));

  const [{ convertidos }] = await db
    .select({ convertidos: sql<number>`count(*)` })
    .from(leads)
    .where(
      and(
        eq(leads.clinicaId, clinicaId),
        eq(leads.status, "convertido"),
        gte(leads.createdAt, desde),
        lt(leads.createdAt, ate),
      ),
    );

  if (Number(total) === 0) return 0;
  return Math.round((Number(convertidos) / Number(total)) * 100);
}

async function montarFunil(clinicaId: string): Promise<FunnelStageDTO[]> {
  const [{ totalLeads }] = await db
    .select({ totalLeads: sql<number>`count(*)` })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  const [{ qualificados }] = await db
    .select({ qualificados: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), sql`${leads.status} IN ('qualificado', 'convertido')`));

  const [{ agendados }] = await db
    .select({ agendados: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(eq(agendamentos.clinicaId, clinicaId));

  const [{ atendidos }] = await db
    .select({ atendidos: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(and(eq(agendamentos.clinicaId, clinicaId), eq(agendamentos.status, "concluido")));

  return [
    { stage: "Novo", value: Number(totalLeads) },
    { stage: "Qualificado", value: Number(qualificados) },
    { stage: "Agendado", value: Number(agendados) },
    { stage: "Atendido", value: Number(atendidos) },
  ];
}

async function montarAgendamentosSemana(clinicaId: string): Promise<AgendamentosDiaDTO[]> {
  const hoje = new Date();
  const diaSemana = hoje.getDay();
  const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
  const segunda = new Date(hoje);
  segunda.setDate(segunda.getDate() + deslocamentoSegunda);
  segunda.setHours(0, 0, 0, 0);

  const domingoSeguinte = new Date(segunda);
  domingoSeguinte.setDate(domingoSeguinte.getDate() + 7);

  const linhas = await db
    .select({ dataHora: agendamentos.dataHora })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, segunda),
        lt(agendamentos.dataHora, domingoSeguinte),
      ),
    );

  const LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const contagemPorDia = new Array(7).fill(0) as number[];

  for (const linha of linhas) {
    const diffDias = Math.floor((linha.dataHora.getTime() - segunda.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDias >= 0 && diffDias < 7) {
      contagemPorDia[diffDias] += 1;
    }
  }

  return LABELS.map((dia, indice) => ({ dia, quantidade: contagemPorDia[indice] }));
}

export async function getDashboardData(clinicaId: string): Promise<DashboardData> {
  const agora = new Date();
  const h24Atras = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  const h48Atras = new Date(agora.getTime() - 48 * 60 * 60 * 1000);
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);
  const quatorzeDiasAtras = new Date(agora.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    conversasAtuais,
    conversasAnteriores,
    agendamentosHoje,
    agendamentosOntem,
    leadsAtuais,
    leadsAnteriores,
    taxaAtual,
    taxaAnterior,
    funil,
    agendamentosSemana,
  ] = await Promise.all([
    contarConversasAtivas(clinicaId, h24Atras, agora),
    contarConversasAtivas(clinicaId, h48Atras, h24Atras),
    contarAgendamentosNoDia(clinicaId, agora),
    contarAgendamentosNoDia(clinicaId, ontem),
    contarNovosLeads(clinicaId, h24Atras, agora),
    contarNovosLeads(clinicaId, h48Atras, h24Atras),
    calcularTaxaConversao(clinicaId, seteDiasAtras, agora),
    calcularTaxaConversao(clinicaId, quatorzeDiasAtras, seteDiasAtras),
    montarFunil(clinicaId),
    montarAgendamentosSemana(clinicaId),
  ]);

  const metricas: SummaryMetricDTO[] = [
    {
      icon: "conversas",
      label: "Conversas ativas",
      value: conversasAtuais,
      format: "count",
      trend: calcularTendencia(conversasAtuais, conversasAnteriores),
    },
    {
      icon: "agendamentos",
      label: "Agendamentos do dia",
      value: agendamentosHoje,
      format: "count",
      trend: calcularTendencia(agendamentosHoje, agendamentosOntem),
    },
    {
      icon: "leads",
      label: "Novos leads",
      value: leadsAtuais,
      format: "count",
      trend: calcularTendencia(leadsAtuais, leadsAnteriores),
    },
    {
      icon: "conversao",
      label: "Taxa de conversão",
      value: taxaAtual,
      format: "percent",
      trend: calcularTendencia(taxaAtual, taxaAnterior),
    },
  ];

  return { metricas, funil, agendamentosSemana };
}
```

**Conteúdo atual de `server/src/routes/painel.ts` (para referência do diff):**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getDashboardData } from "../services/dashboard.js";

export const painelRouter = Router();

painelRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const [clinica] = await db
      .select({ id: clinicas.id, nome: clinicas.nome, email: clinicas.email })
      .from(clinicas)
      .where(eq(clinicas.id, req.clinicaId));

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json(clinica);
  } catch (err) {
    next(err);
  }
});

painelRouter.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const dados = await getDashboardData(req.clinicaId);
    res.json(dados);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 1: Substituir `server/src/services/dashboard.ts` pelo conteúdo completo abaixo**

```ts
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Tx } from "../db/tenant-context.js";
import { agendamentos, conversas, leads } from "../db/schema.js";

export interface Tendencia {
  direction: "up" | "down";
  delta: number;
}

export interface SummaryMetricDTO {
  icon: "conversas" | "agendamentos" | "leads" | "conversao";
  label: string;
  value: number;
  format: "count" | "percent";
  trend: Tendencia;
}

export interface FunnelStageDTO {
  stage: string;
  value: number;
}

export interface AgendamentosDiaDTO {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetricDTO[];
  funil: FunnelStageDTO[];
  agendamentosSemana: AgendamentosDiaDTO[];
}

function calcularTendencia(atual: number, anterior: number): Tendencia {
  if (anterior === 0) {
    return { direction: atual > 0 ? "up" : "down", delta: atual > 0 ? 100 : 0 };
  }
  const deltaPercentual = Math.round(((atual - anterior) / anterior) * 100);
  return { direction: deltaPercentual >= 0 ? "up" : "down", delta: Math.abs(deltaPercentual) };
}

async function contarConversasAtivas(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(distinct ${conversas.leadId})` })
    .from(conversas)
    .where(
      and(
        eq(conversas.clinicaId, clinicaId),
        gte(conversas.createdAt, desde),
        lt(conversas.createdAt, ate),
      ),
    );
  return Number(total);
}

async function contarAgendamentosNoDia(tx: Tx, clinicaId: string, dia: Date): Promise<number> {
  const inicioDia = new Date(dia);
  inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(inicioDia);
  fimDia.setDate(fimDia.getDate() + 1);

  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, inicioDia),
        lt(agendamentos.dataHora, fimDia),
      ),
    );
  return Number(total);
}

async function contarNovosLeads(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));
  return Number(total);
}

async function calcularTaxaConversao(
  tx: Tx,
  clinicaId: string,
  desde: Date,
  ate: Date,
): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), gte(leads.createdAt, desde), lt(leads.createdAt, ate)));

  const [{ convertidos }] = await tx
    .select({ convertidos: sql<number>`count(*)` })
    .from(leads)
    .where(
      and(
        eq(leads.clinicaId, clinicaId),
        eq(leads.status, "convertido"),
        gte(leads.createdAt, desde),
        lt(leads.createdAt, ate),
      ),
    );

  if (Number(total) === 0) return 0;
  return Math.round((Number(convertidos) / Number(total)) * 100);
}

async function montarFunil(tx: Tx, clinicaId: string): Promise<FunnelStageDTO[]> {
  const [{ totalLeads }] = await tx
    .select({ totalLeads: sql<number>`count(*)` })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  const [{ qualificados }] = await tx
    .select({ qualificados: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), sql`${leads.status} IN ('qualificado', 'convertido')`));

  const [{ agendados }] = await tx
    .select({ agendados: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(eq(agendamentos.clinicaId, clinicaId));

  const [{ atendidos }] = await tx
    .select({ atendidos: sql<number>`count(distinct ${agendamentos.leadId})` })
    .from(agendamentos)
    .where(and(eq(agendamentos.clinicaId, clinicaId), eq(agendamentos.status, "concluido")));

  return [
    { stage: "Novo", value: Number(totalLeads) },
    { stage: "Qualificado", value: Number(qualificados) },
    { stage: "Agendado", value: Number(agendados) },
    { stage: "Atendido", value: Number(atendidos) },
  ];
}

async function montarAgendamentosSemana(tx: Tx, clinicaId: string): Promise<AgendamentosDiaDTO[]> {
  const hoje = new Date();
  const diaSemana = hoje.getDay();
  const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
  const segunda = new Date(hoje);
  segunda.setDate(segunda.getDate() + deslocamentoSegunda);
  segunda.setHours(0, 0, 0, 0);

  const domingoSeguinte = new Date(segunda);
  domingoSeguinte.setDate(domingoSeguinte.getDate() + 7);

  const linhas = await tx
    .select({ dataHora: agendamentos.dataHora })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        gte(agendamentos.dataHora, segunda),
        lt(agendamentos.dataHora, domingoSeguinte),
      ),
    );

  const LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const contagemPorDia = new Array(7).fill(0) as number[];

  for (const linha of linhas) {
    const diffDias = Math.floor((linha.dataHora.getTime() - segunda.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDias >= 0 && diffDias < 7) {
      contagemPorDia[diffDias] += 1;
    }
  }

  return LABELS.map((dia, indice) => ({ dia, quantidade: contagemPorDia[indice] }));
}

export async function getDashboardData(tx: Tx, clinicaId: string): Promise<DashboardData> {
  const agora = new Date();
  const h24Atras = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  const h48Atras = new Date(agora.getTime() - 48 * 60 * 60 * 1000);
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);
  const quatorzeDiasAtras = new Date(agora.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    conversasAtuais,
    conversasAnteriores,
    agendamentosHoje,
    agendamentosOntem,
    leadsAtuais,
    leadsAnteriores,
    taxaAtual,
    taxaAnterior,
    funil,
    agendamentosSemana,
  ] = await Promise.all([
    contarConversasAtivas(tx, clinicaId, h24Atras, agora),
    contarConversasAtivas(tx, clinicaId, h48Atras, h24Atras),
    contarAgendamentosNoDia(tx, clinicaId, agora),
    contarAgendamentosNoDia(tx, clinicaId, ontem),
    contarNovosLeads(tx, clinicaId, h24Atras, agora),
    contarNovosLeads(tx, clinicaId, h48Atras, h24Atras),
    calcularTaxaConversao(tx, clinicaId, seteDiasAtras, agora),
    calcularTaxaConversao(tx, clinicaId, quatorzeDiasAtras, seteDiasAtras),
    montarFunil(tx, clinicaId),
    montarAgendamentosSemana(tx, clinicaId),
  ]);

  const metricas: SummaryMetricDTO[] = [
    {
      icon: "conversas",
      label: "Conversas ativas",
      value: conversasAtuais,
      format: "count",
      trend: calcularTendencia(conversasAtuais, conversasAnteriores),
    },
    {
      icon: "agendamentos",
      label: "Agendamentos do dia",
      value: agendamentosHoje,
      format: "count",
      trend: calcularTendencia(agendamentosHoje, agendamentosOntem),
    },
    {
      icon: "leads",
      label: "Novos leads",
      value: leadsAtuais,
      format: "count",
      trend: calcularTendencia(leadsAtuais, leadsAnteriores),
    },
    {
      icon: "conversao",
      label: "Taxa de conversão",
      value: taxaAtual,
      format: "percent",
      trend: calcularTendencia(taxaAtual, taxaAnterior),
    },
  ];

  return { metricas, funil, agendamentosSemana };
}
```

- [ ] **Step 2: Substituir `server/src/routes/painel.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getDashboardData } from "../services/dashboard.js";

export const painelRouter = Router();

painelRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const [clinica] = await db
      .select({ id: clinicas.id, nome: clinicas.nome, email: clinicas.email })
      .from(clinicas)
      .where(eq(clinicas.id, req.clinicaId));

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json(clinica);
  } catch (err) {
    next(err);
  }
});

painelRouter.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const dados = await withClinicaContext(clinicaId, (tx) => getDashboardData(tx, clinicaId));
    res.json(dados);
  } catch (err) {
    next(err);
  }
});
```

Note: a rota `/me` não muda — consulta só `clinicas`, tabela sem RLS, continua usando `db` diretamente.

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/services/dashboard.ts server/src/routes/painel.ts
git commit -m "feat: refatorar dashboard.ts para receber tx e aplicar withClinicaContext em painel.ts"
```

---

### Task 5: Aplicar `withClinicaContext` em `seed.ts`

**Files:**
- Modify: `server/src/db/seed.ts`

**Interfaces:**
- Consumes: `withClinicaContext` de `./tenant-context.js` (Task 2).

Importante: a checagem de idempotência (`SELECT count(*) FROM leads WHERE clinica_id = ...`) também precisa rodar dentro de `withClinicaContext` — sem isso, com RLS ativo e `app.clinica_id` não definido, essa contagem sempre retornaria 0 (RLS filtra todas as linhas quando a variável de sessão está ausente), fazendo o seed reinserir dados de negócio a cada execução em vez de detectar que já existem. Por isso a função inteira `seedDadosDeExemplo` é envolvida, não só as inserções finais.

**Conteúdo atual de `server/src/db/seed.ts` (para referência do diff):**

```ts
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./client.js";
import { agendamentos, clinicas, conversas, leads } from "./schema.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

function horasAtras(horas: number): Date {
  return new Date(Date.now() - horas * 60 * 60 * 1000);
}

function horarioHoje(hora: number): Date {
  const data = new Date();
  data.setHours(hora, 0, 0, 0);
  return data;
}

async function seedDadosDeExemplo(clinicaId: string) {
  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  if (Number(total) > 0) {
    console.log("dados de exemplo já existem, pulando seed de negócio");
    return;
  }

  const leadsSeed = [
    { nome: "Marina Costa", telefone: "+5511912340001", status: "convertido", criadoHorasAtras: 240 },
    { nome: "Rafael Nunes", telefone: "+5511912340002", status: "qualificado", criadoHorasAtras: 200 },
    { nome: "Juliana Alves", telefone: "+5511912340003", status: "novo", criadoHorasAtras: 10 },
    { nome: "Pedro Menezes", telefone: "+5511912340004", status: "novo", criadoHorasAtras: 5 },
    { nome: "Camila Duarte", telefone: "+5511912340005", status: "convertido", criadoHorasAtras: 80 },
    { nome: "Bruno Ferreira", telefone: "+5511912340006", status: "convertido", criadoHorasAtras: 300 },
    { nome: "Larissa Prado", telefone: "+5511912340007", status: "qualificado", criadoHorasAtras: 30 },
    { nome: "Diego Martins", telefone: "+5511912340008", status: "qualificado", criadoHorasAtras: 150 },
  ] as const;

  const leadsInseridos = await db
    .insert(leads)
    .values(
      leadsSeed.map((lead) => ({
        clinicaId,
        nome: lead.nome,
        telefone: lead.telefone,
        status: lead.status,
        origem: "whatsapp",
        createdAt: horasAtras(lead.criadoHorasAtras),
      })),
    )
    .returning({ id: leads.id, nome: leads.nome });

  function encontrarLeadId(nome: string): string {
    const lead = leadsInseridos.find((item) => item.nome === nome);
    if (!lead) {
      throw new Error(`lead de seed não encontrado: ${nome}`);
    }
    return lead.id;
  }

  await db.insert(conversas).values([
    {
      clinicaId,
      leadId: encontrarLeadId("Juliana Alves"),
      papel: "user",
      conteudo: "Oi, gostaria de saber mais sobre harmonização facial",
      createdAt: horasAtras(2),
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Juliana Alves"),
      papel: "assistant",
      conteudo: "Olá Juliana! Claro, posso te passar mais detalhes.",
      createdAt: horasAtras(1.9),
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Pedro Menezes"),
      papel: "user",
      conteudo: "Quanto custa uma limpeza de pele?",
      createdAt: horasAtras(0.5),
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Camila Duarte"),
      papel: "user",
      conteudo: "Vocês atendem convênio odontológico?",
      createdAt: horasAtras(30),
    },
  ]);

  const hoje = new Date();
  const diaSemana = hoje.getDay();
  const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
  const segunda = new Date(hoje);
  segunda.setDate(segunda.getDate() + deslocamentoSegunda);
  segunda.setHours(0, 0, 0, 0);

  function horarioNaSemana(diasAposSegunda: number, hora: number): Date {
    const data = new Date(segunda);
    data.setDate(data.getDate() + diasAposSegunda);
    data.setHours(hora, 0, 0, 0);
    return data;
  }

  await db.insert(agendamentos).values([
    {
      clinicaId,
      leadId: encontrarLeadId("Marina Costa"),
      dataHora: horarioNaSemana(0, 9),
      status: "concluido",
      observacoes: "Clareamento dental",
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Rafael Nunes"),
      dataHora: horarioNaSemana(1, 14),
      status: "confirmado",
      observacoes: "Avaliação odontológica",
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Bruno Ferreira"),
      dataHora: horarioNaSemana(2, 10),
      status: "concluido",
      observacoes: "Extração de siso",
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Camila Duarte"),
      dataHora: horarioNaSemana(3, 16),
      status: "confirmado",
      observacoes: "Consulta de retorno",
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Diego Martins"),
      dataHora: horarioHoje(15),
      status: "confirmado",
      observacoes: "Tratamento de canal",
    },
    {
      clinicaId,
      leadId: encontrarLeadId("Larissa Prado"),
      dataHora: horarioNaSemana(4, 11),
      status: "cancelado",
      observacoes: "Botox",
    },
  ]);

  console.log("dados de exemplo (leads, conversas, agendamentos) inseridos");
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O script de seed não deve rodar em produção.");
  }

  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  let clinicaId: string;

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    clinicaId = existente.id;
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    const [nova] = await db
      .insert(clinicas)
      .values({
        nome: "Clínica Sorriso",
        tipo: "odontologica",
        email: EMAIL_DEV,
        passwordHash,
      })
      .returning({ id: clinicas.id });
    clinicaId = nova.id;
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

  await seedDadosDeExemplo(clinicaId);

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 1: Substituir `server/src/db/seed.ts` pelo conteúdo completo abaixo**

```ts
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./client.js";
import { agendamentos, clinicas, conversas, leads } from "./schema.js";
import { withClinicaContext } from "./tenant-context.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

function horasAtras(horas: number): Date {
  return new Date(Date.now() - horas * 60 * 60 * 1000);
}

function horarioHoje(hora: number): Date {
  const data = new Date();
  data.setHours(hora, 0, 0, 0);
  return data;
}

async function seedDadosDeExemplo(clinicaId: string) {
  await withClinicaContext(clinicaId, async (tx) => {
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(leads)
      .where(eq(leads.clinicaId, clinicaId));

    if (Number(total) > 0) {
      console.log("dados de exemplo já existem, pulando seed de negócio");
      return;
    }

    const leadsSeed = [
      { nome: "Marina Costa", telefone: "+5511912340001", status: "convertido", criadoHorasAtras: 240 },
      { nome: "Rafael Nunes", telefone: "+5511912340002", status: "qualificado", criadoHorasAtras: 200 },
      { nome: "Juliana Alves", telefone: "+5511912340003", status: "novo", criadoHorasAtras: 10 },
      { nome: "Pedro Menezes", telefone: "+5511912340004", status: "novo", criadoHorasAtras: 5 },
      { nome: "Camila Duarte", telefone: "+5511912340005", status: "convertido", criadoHorasAtras: 80 },
      { nome: "Bruno Ferreira", telefone: "+5511912340006", status: "convertido", criadoHorasAtras: 300 },
      { nome: "Larissa Prado", telefone: "+5511912340007", status: "qualificado", criadoHorasAtras: 30 },
      { nome: "Diego Martins", telefone: "+5511912340008", status: "qualificado", criadoHorasAtras: 150 },
    ] as const;

    const leadsInseridos = await tx
      .insert(leads)
      .values(
        leadsSeed.map((lead) => ({
          clinicaId,
          nome: lead.nome,
          telefone: lead.telefone,
          status: lead.status,
          origem: "whatsapp",
          createdAt: horasAtras(lead.criadoHorasAtras),
        })),
      )
      .returning({ id: leads.id, nome: leads.nome });

    function encontrarLeadId(nome: string): string {
      const lead = leadsInseridos.find((item) => item.nome === nome);
      if (!lead) {
        throw new Error(`lead de seed não encontrado: ${nome}`);
      }
      return lead.id;
    }

    await tx.insert(conversas).values([
      {
        clinicaId,
        leadId: encontrarLeadId("Juliana Alves"),
        papel: "user",
        conteudo: "Oi, gostaria de saber mais sobre harmonização facial",
        createdAt: horasAtras(2),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Juliana Alves"),
        papel: "assistant",
        conteudo: "Olá Juliana! Claro, posso te passar mais detalhes.",
        createdAt: horasAtras(1.9),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Pedro Menezes"),
        papel: "user",
        conteudo: "Quanto custa uma limpeza de pele?",
        createdAt: horasAtras(0.5),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Camila Duarte"),
        papel: "user",
        conteudo: "Vocês atendem convênio odontológico?",
        createdAt: horasAtras(30),
      },
    ]);

    const hoje = new Date();
    const diaSemana = hoje.getDay();
    const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
    const segunda = new Date(hoje);
    segunda.setDate(segunda.getDate() + deslocamentoSegunda);
    segunda.setHours(0, 0, 0, 0);

    function horarioNaSemana(diasAposSegunda: number, hora: number): Date {
      const data = new Date(segunda);
      data.setDate(data.getDate() + diasAposSegunda);
      data.setHours(hora, 0, 0, 0);
      return data;
    }

    await tx.insert(agendamentos).values([
      {
        clinicaId,
        leadId: encontrarLeadId("Marina Costa"),
        dataHora: horarioNaSemana(0, 9),
        status: "concluido",
        observacoes: "Clareamento dental",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Rafael Nunes"),
        dataHora: horarioNaSemana(1, 14),
        status: "confirmado",
        observacoes: "Avaliação odontológica",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Bruno Ferreira"),
        dataHora: horarioNaSemana(2, 10),
        status: "concluido",
        observacoes: "Extração de siso",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Camila Duarte"),
        dataHora: horarioNaSemana(3, 16),
        status: "confirmado",
        observacoes: "Consulta de retorno",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Diego Martins"),
        dataHora: horarioHoje(15),
        status: "confirmado",
        observacoes: "Tratamento de canal",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Larissa Prado"),
        dataHora: horarioNaSemana(4, 11),
        status: "cancelado",
        observacoes: "Botox",
      },
    ]);

    console.log("dados de exemplo (leads, conversas, agendamentos) inseridos");
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O script de seed não deve rodar em produção.");
  }

  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  let clinicaId: string;

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    clinicaId = existente.id;
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    const [nova] = await db
      .insert(clinicas)
      .values({
        nome: "Clínica Sorriso",
        tipo: "odontologica",
        email: EMAIL_DEV,
        passwordHash,
      })
      .returning({ id: clinicas.id });
    clinicaId = nova.id;
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

  await seedDadosDeExemplo(clinicaId);

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Note: `main()` continua usando `db` diretamente para `clinicas` (sem RLS) — só `seedDadosDeExemplo` passa a rodar dentro de `withClinicaContext`.

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Commit**

```bash
git add server/src/db/seed.ts
git commit -m "feat: aplicar withClinicaContext no seed de dados de exemplo"
```

---

### Task 6: Documentação e verificação final

**Files:**
- Modify: `docs/architecture.md`
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

**Conteúdo atual da seção "Multi-tenancy" em `docs/architecture.md` (para referência do diff):**

```markdown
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
```

- [ ] **Step 1: Atualizar a seção "Multi-tenancy" em `docs/architecture.md`**

Substituir o bloco citado acima (do `## Multi-tenancy` até o parágrafo final "sem uma segunda linha de defesa no banco.") pelo conteúdo completo abaixo:

```markdown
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
```

- [ ] **Step 2: Adicionar, em `server/README.md`, a seção sobre RLS ativo**

Adicionar, próximo às seções já existentes de Dashboard/Agenda, o seguinte bloco:

```markdown
### RLS (Row Level Security) ativo

A partir da migration `0003_rls_role.sql`, a aplicação conecta ao
Postgres como a role restrita `duplla_app` (via `APP_DATABASE_URL`),
sem privilégio de superusuário — o isolamento entre clínicas passa a
ser garantido também pelo banco, não só pelo filtro `WHERE clinica_id
= ?` em cada query. `DATABASE_URL` (superusuário) continua existindo,
mas só é usado por `pnpm migrate`.

A senha padrão da role (`duplla_app_dev_password`, definida na própria
migration) é um valor de desenvolvimento — troque antes de qualquer
ambiente real, assim como o `JWT_SECRET`.

### Verificar o RLS

1. Rode `pnpm migrate` (aplica também a nova migration `0003_rls_role.sql`).
2. Defina `APP_DATABASE_URL` no seu `.env` (veja `.env.example`).
3. Rode `pnpm seed` — deve funcionar normalmente. Se a policy estiver
   mal configurada, o seed falha aqui.
4. Suba o backend e o painel, faça login, confirme que Dashboard e
   Agenda continuam mostrando os dados certos.
5. Teste negativo de isolamento: conecte via `psql` como `duplla_app`
   (`psql "postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas"`)
   e rode:
   ```sql
   SELECT set_config('app.clinica_id', '00000000-0000-0000-0000-000000000000', true);
   SELECT * FROM leads;
   ```
   Deve retornar zero linhas, mesmo que existam leads no banco — prova
   de que o isolamento depende do RLS, não só da disciplina de sempre
   incluir `WHERE clinica_id = ?`.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros. (O painel não tem nenhuma mudança de código nesta branch — este step é só a verificação de fechamento, consistente com os ciclos anteriores.)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: documentar ativacao do RLS e checklist de verificacao"
```
