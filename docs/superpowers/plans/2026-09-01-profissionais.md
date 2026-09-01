# Cadastro de Profissionais e Especialidades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar um cadastro real de profissionais (nome, especialidade, disponibilidade semanal em blocos de horário) dentro da tela Configurações, com CRUD completo e "exclusão" via desativação (não remoção).

**Architecture:** Duas tabelas novas (`profissionais`, `profissional_disponibilidade`) com RLS ativo desde o início, seguindo o padrão já estabelecido. Um novo router `server/src/routes/profissionais.ts` (GET/POST/PATCH, todos via `withClinicaContext`). No painel, um novo módulo de API e um card autossuficiente (`ProfissionaisCard`) inserido dentro de `ConfiguracoesView`, que hoje é 100% mockada — só essa seção nova passa a ter dados reais.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS), Next.js App Router (client component), TypeScript.

**Spec:** `docs/superpowers/specs/2026-09-01-profissionais-design.md`

## Global Constraints

- As duas tabelas novas seguem o mesmo padrão de RLS já estabelecido: `clinica_id` direto em cada tabela, `ENABLE`/`FORCE ROW LEVEL SECURITY`, policy `tenant_isolation`, grants `SELECT, INSERT, UPDATE, DELETE` para a role `duplla_app`.
- Toda query/mutação roda dentro de `withClinicaContext` (já existente desde o ciclo de RLS) — sem exceção.
- Resposta HTTP das rotas de escrita (POST/PATCH) só é enviada DEPOIS que a transação resolve — nunca de dentro do callback (lição já aplicada em todos os routers desde o ciclo de RLS).
- `dia_semana`: 0 = domingo ... 6 = sábado (convenção já usada no resto do projeto, ex. `Date.getDay()`).
- Um profissional pode ter múltiplos blocos de disponibilidade no mesmo `dia_semana`.
- "Excluir" profissional na UI nunca remove a linha — sempre `PATCH` com `{ ativo: false }`. Não existe rota `DELETE`.
- `nome`/`especialidade` obrigatórios (não vazios após trim) na criação e quando informados numa atualização parcial.
- Sem login próprio por profissional — nenhuma mudança no modelo de autenticação.
- Sem testes automatizados neste projeto — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual (o usuário já tem Docker rodando neste ciclo, então a checagem manual pode ser feita de verdade).

---

### Task 1: Schema e migration

**Files:**
- Modify: `server/src/db/schema.ts`
- Create: `db/migrations/0004_profissionais.sql`

**Interfaces:**
- Produces: `profissionais`, `profissionalDisponibilidade` (tabelas Drizzle), consumidas pela Task 2.

**Conteúdo atual de `server/src/db/schema.ts` (para referência do diff):**

```ts
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const clinicas = pgTable("clinicas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  tipo: text("tipo"),
  telefoneWhatsapp: text("telefone_whatsapp").unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  promptCustomizado: text("prompt_customizado"),
  horarioFuncionamento: jsonb("horario_funcionamento"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const baseConhecimento = pgTable("base_conhecimento", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  titulo: text("titulo").notNull(),
  conteudo: text("conteudo").notNull(),
  tags: text("tags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  telefone: text("telefone").notNull(),
  nome: text("nome"),
  status: text("status").notNull().default("novo"),
  origem: text("origem"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  papel: text("papel").notNull(),
  conteudo: text("conteudo").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agendamentos = pgTable("agendamentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  dataHora: timestamp("data_hora", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("confirmado"),
  observacoes: text("observacoes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 1: Substituir `server/src/db/schema.ts` pelo conteúdo completo abaixo**

```ts
import {
  boolean,
  jsonb,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const clinicas = pgTable("clinicas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  tipo: text("tipo"),
  telefoneWhatsapp: text("telefone_whatsapp").unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  promptCustomizado: text("prompt_customizado"),
  horarioFuncionamento: jsonb("horario_funcionamento"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const baseConhecimento = pgTable("base_conhecimento", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  titulo: text("titulo").notNull(),
  conteudo: text("conteudo").notNull(),
  tags: text("tags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  telefone: text("telefone").notNull(),
  nome: text("nome"),
  status: text("status").notNull().default("novo"),
  origem: text("origem"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  papel: text("papel").notNull(),
  conteudo: text("conteudo").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agendamentos = pgTable("agendamentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  dataHora: timestamp("data_hora", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("confirmado"),
  observacoes: text("observacoes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profissionais = pgTable("profissionais", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(),
  especialidade: text("especialidade").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profissionalDisponibilidade = pgTable("profissional_disponibilidade", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  profissionalId: uuid("profissional_id")
    .notNull()
    .references(() => profissionais.id, { onDelete: "cascade" }),
  diaSemana: smallint("dia_semana").notNull(),
  horaInicio: time("hora_inicio").notNull(),
  horaFim: time("hora_fim").notNull(),
});
```

- [ ] **Step 2: Criar `db/migrations/0004_profissionais.sql` com o conteúdo completo abaixo**

```sql
CREATE TABLE IF NOT EXISTS profissionais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    especialidade TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profissionais_clinica_id ON profissionais(clinica_id);

CREATE TABLE IF NOT EXISTS profissional_disponibilidade (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profissional_disponibilidade_clinica_id ON profissional_disponibilidade(clinica_id);
CREATE INDEX IF NOT EXISTS idx_profissional_disponibilidade_profissional_id ON profissional_disponibilidade(profissional_id);

ALTER TABLE profissionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE profissional_disponibilidade ENABLE ROW LEVEL SECURITY;

ALTER TABLE profissionais FORCE ROW LEVEL SECURITY;
ALTER TABLE profissional_disponibilidade FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON profissionais
    USING (clinica_id = current_setting('app.clinica_id', true)::uuid);
CREATE POLICY tenant_isolation ON profissional_disponibilidade
    USING (clinica_id = current_setting('app.clinica_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON profissionais TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON profissional_disponibilidade TO duplla_app;
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Aplicar a migration contra o banco local**

Run: `cd server && pnpm migrate`
Expected: saída mostra `apply 0004_profissionais.sql` (as migrations anteriores devem aparecer como `skip ... (already applied)`).

- [ ] **Step 5: Commit**

```bash
git add server/src/db/schema.ts db/migrations/0004_profissionais.sql
git commit -m "feat: adicionar schema e migration de profissionais e disponibilidade"
```

---

### Task 2: Rotas de profissionais no backend

**Files:**
- Create: `server/src/routes/profissionais.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `withClinicaContext` de `../db/tenant-context.js`; `profissionais`, `profissionalDisponibilidade` de `../db/schema.js`; `requireAuth`.
- Produces: `profissionaisRouter`, montado em `/painel/profissionais`:
  - `GET /` → `{ id, nome, especialidade, ativo, disponibilidade: [{ diaSemana, horaInicio, horaFim }] }[]`
  - `POST /` → body `{ nome, especialidade, disponibilidade: [{ diaSemana, horaInicio, horaFim }] }` → `{ id: string }` (201)
  - `PATCH /:id` → body parcial `{ nome?, especialidade?, ativo?, disponibilidade? }` → `{ id: string }` ou 404

  Consumido pela Task 3 (`fetchProfissionais`, `criarProfissional`, `atualizarProfissional`).

**Conteúdo atual de `server/src/index.ts` (para referência do diff):**

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { agendamentosRouter } from "./routes/agendamentos.js";
import { authRouter } from "./routes/auth.js";
import { baseConhecimentoRouter } from "./routes/base-conhecimento.js";
import { leadsRouter } from "./routes/leads.js";
import { painelRouter } from "./routes/painel.js";
import { webhookRouter } from "./routes/webhook.js";

const app = express();
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/painel", painelRouter);
app.use("/painel/leads", leadsRouter);
app.use("/painel/agendamentos", agendamentosRouter);
app.use("/painel/base-conhecimento", baseConhecimentoRouter);
app.use("/webhook", webhookRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3333);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
```

- [ ] **Step 1: Criar `server/src/routes/profissionais.ts` com o conteúdo completo abaixo**

```ts
import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { profissionais, profissionalDisponibilidade } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const profissionaisRouter = Router();

const REGEX_HORA = /^\d{2}:\d{2}(:\d{2})?$/;

interface BlocoDisponibilidade {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
}

function validarDisponibilidade(valor: unknown): BlocoDisponibilidade[] | null {
  if (!Array.isArray(valor)) return null;

  const blocos: BlocoDisponibilidade[] = [];

  for (const item of valor) {
    if (typeof item !== "object" || item === null) return null;
    const { diaSemana, horaInicio, horaFim } = item as Record<string, unknown>;

    if (
      typeof diaSemana !== "number" ||
      !Number.isInteger(diaSemana) ||
      diaSemana < 0 ||
      diaSemana > 6
    ) {
      return null;
    }
    if (typeof horaInicio !== "string" || !REGEX_HORA.test(horaInicio)) return null;
    if (typeof horaFim !== "string" || !REGEX_HORA.test(horaFim)) return null;

    blocos.push({ diaSemana, horaInicio, horaFim });
  }

  return blocos;
}

profissionaisRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const resultado = await withClinicaContext(clinicaId, async (tx) => {
      const profissionaisLinhas = await tx
        .select({
          id: profissionais.id,
          nome: profissionais.nome,
          especialidade: profissionais.especialidade,
          ativo: profissionais.ativo,
        })
        .from(profissionais)
        .where(eq(profissionais.clinicaId, clinicaId))
        .orderBy(asc(profissionais.nome));

      const disponibilidadeLinhas = await tx
        .select({
          profissionalId: profissionalDisponibilidade.profissionalId,
          diaSemana: profissionalDisponibilidade.diaSemana,
          horaInicio: profissionalDisponibilidade.horaInicio,
          horaFim: profissionalDisponibilidade.horaFim,
        })
        .from(profissionalDisponibilidade)
        .where(eq(profissionalDisponibilidade.clinicaId, clinicaId));

      return profissionaisLinhas.map((profissional) => ({
        ...profissional,
        disponibilidade: disponibilidadeLinhas
          .filter((bloco) => bloco.profissionalId === profissional.id)
          .map((bloco) => ({
            diaSemana: bloco.diaSemana,
            horaInicio: bloco.horaInicio.slice(0, 5),
            horaFim: bloco.horaFim.slice(0, 5),
          })),
      }));
    });

    res.json(resultado);
  } catch (err) {
    next(err);
  }
});

profissionaisRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { nome, especialidade, disponibilidade } = req.body ?? {};

    if (typeof nome !== "string" || !nome.trim()) {
      res.status(400).json({ error: "Campo 'nome' é obrigatório" });
      return;
    }

    if (typeof especialidade !== "string" || !especialidade.trim()) {
      res.status(400).json({ error: "Campo 'especialidade' é obrigatório" });
      return;
    }

    const blocos = validarDisponibilidade(disponibilidade);
    if (blocos === null) {
      res.status(400).json({ error: "Campo 'disponibilidade' inválido" });
      return;
    }

    const criado = await withClinicaContext(clinicaId, async (tx) => {
      const [profissionalCriado] = await tx
        .insert(profissionais)
        .values({ clinicaId, nome: nome.trim(), especialidade: especialidade.trim() })
        .returning({ id: profissionais.id });

      if (blocos.length > 0) {
        await tx.insert(profissionalDisponibilidade).values(
          blocos.map((bloco) => ({
            clinicaId,
            profissionalId: profissionalCriado.id,
            diaSemana: bloco.diaSemana,
            horaInicio: bloco.horaInicio,
            horaFim: bloco.horaFim,
          })),
        );
      }

      return profissionalCriado;
    });

    res.status(201).json({ id: criado.id });
  } catch (err) {
    next(err);
  }
});

profissionaisRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { nome, especialidade, ativo, disponibilidade } = req.body ?? {};

    const atualizacoes: Partial<{ nome: string; especialidade: string; ativo: boolean }> = {};

    if (nome !== undefined) {
      if (typeof nome !== "string" || !nome.trim()) {
        res.status(400).json({ error: "Campo 'nome' inválido" });
        return;
      }
      atualizacoes.nome = nome.trim();
    }

    if (especialidade !== undefined) {
      if (typeof especialidade !== "string" || !especialidade.trim()) {
        res.status(400).json({ error: "Campo 'especialidade' inválido" });
        return;
      }
      atualizacoes.especialidade = especialidade.trim();
    }

    if (ativo !== undefined) {
      if (typeof ativo !== "boolean") {
        res.status(400).json({ error: "Campo 'ativo' inválido" });
        return;
      }
      atualizacoes.ativo = ativo;
    }

    let blocos: BlocoDisponibilidade[] | null = null;
    if (disponibilidade !== undefined) {
      blocos = validarDisponibilidade(disponibilidade);
      if (blocos === null) {
        res.status(400).json({ error: "Campo 'disponibilidade' inválido" });
        return;
      }
    }

    if (Object.keys(atualizacoes).length === 0 && blocos === null) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const profissionalAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [existente] = await tx
        .select({ id: profissionais.id })
        .from(profissionais)
        .where(and(eq(profissionais.id, id), eq(profissionais.clinicaId, clinicaId)));

      if (!existente) return null;

      if (Object.keys(atualizacoes).length > 0) {
        await tx.update(profissionais).set(atualizacoes).where(eq(profissionais.id, id));
      }

      if (blocos !== null) {
        await tx
          .delete(profissionalDisponibilidade)
          .where(eq(profissionalDisponibilidade.profissionalId, id));

        if (blocos.length > 0) {
          await tx.insert(profissionalDisponibilidade).values(
            blocos.map((bloco) => ({
              clinicaId,
              profissionalId: id,
              diaSemana: bloco.diaSemana,
              horaInicio: bloco.horaInicio,
              horaFim: bloco.horaFim,
            })),
          );
        }
      }

      return { id };
    });

    if (!profissionalAtualizado) {
      res.status(404).json({ error: "Profissional não encontrado" });
      return;
    }

    res.json({ id: profissionalAtualizado.id });
  } catch (err) {
    next(err);
  }
});
```

Note: `bloco.horaInicio.slice(0, 5)`/`bloco.horaFim.slice(0, 5)` no `GET /` assumem que o Drizzle retorna a coluna `TIME` como string (ex.: `"09:00:00"`), normalizando para `"09:00"` (formato aceito por `<input type="time">` no frontend). Se o typecheck acusar que o tipo retornado não é `string` (ex.: vier tipado como algo diferente), ajuste APENAS a formatação/tipo dessas duas linhas para bater com o que o Drizzle realmente retorna, mantendo a lógica (normalizar para `"HH:MM"`) — documente qualquer ajuste desse tipo no relatório da task.

- [ ] **Step 2: Montar `profissionaisRouter` em `server/src/index.ts`**

Substituir o conteúdo completo do arquivo por:

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { agendamentosRouter } from "./routes/agendamentos.js";
import { authRouter } from "./routes/auth.js";
import { baseConhecimentoRouter } from "./routes/base-conhecimento.js";
import { leadsRouter } from "./routes/leads.js";
import { painelRouter } from "./routes/painel.js";
import { profissionaisRouter } from "./routes/profissionais.js";
import { webhookRouter } from "./routes/webhook.js";

const app = express();
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/painel", painelRouter);
app.use("/painel/leads", leadsRouter);
app.use("/painel/agendamentos", agendamentosRouter);
app.use("/painel/base-conhecimento", baseConhecimentoRouter);
app.use("/painel/profissionais", profissionaisRouter);
app.use("/webhook", webhookRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3333);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/profissionais.ts server/src/index.ts
git commit -m "feat: adicionar rotas de profissionais (listar, criar, atualizar)"
```

---

### Task 3: Módulo de API do painel

**Files:**
- Create: `painel/src/lib/api/profissionais.ts`

**Interfaces:**
- Consumes: `SessaoExpiradaError` de `@/lib/api/sessao`.
- Produces: tipos `DisponibilidadeBloco`, `Profissional`, `SalvarProfissionalPayload`, `AtualizarProfissionalPayload`; funções `fetchProfissionais()`, `criarProfissional(payload)`, `atualizarProfissional(id, payload)`. Consumidos pela Task 4.

- [ ] **Step 1: Criar `painel/src/lib/api/profissionais.ts` com o conteúdo completo abaixo**

```ts
import { SessaoExpiradaError } from "./sessao";

export interface DisponibilidadeBloco {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
}

export interface Profissional {
  id: string;
  nome: string;
  especialidade: string;
  ativo: boolean;
  disponibilidade: DisponibilidadeBloco[];
}

export interface SalvarProfissionalPayload {
  nome: string;
  especialidade: string;
  disponibilidade: DisponibilidadeBloco[];
}

export interface AtualizarProfissionalPayload {
  nome?: string;
  especialidade?: string;
  ativo?: boolean;
  disponibilidade?: DisponibilidadeBloco[];
}

async function tratarResposta<T>(resposta: Response, mensagemErro: string): Promise<T> {
  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error(mensagemErro);
  }

  return resposta.json();
}

export async function fetchProfissionais(): Promise<Profissional[]> {
  const resposta = await fetch("/api/painel/profissionais");
  return tratarResposta<Profissional[]>(resposta, "Não foi possível carregar os profissionais");
}

export async function criarProfissional(
  payload: SalvarProfissionalPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/profissionais", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o profissional");
}

export async function atualizarProfissional(
  id: string,
  payload: AtualizarProfissionalPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/profissionais/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o profissional");
}
```

Note: `/api/painel/:path*` já está coberto pelo rewrite existente em `painel/next.config.ts` (usado por todos os módulos de API anteriores) — nenhuma mudança de configuração necessária.

- [ ] **Step 2: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Commit**

```bash
git add painel/src/lib/api/profissionais.ts
git commit -m "feat: adicionar modulo de API de profissionais"
```

---

### Task 4: Componentes de profissionais e integração em Configurações

**Files:**
- Create: `painel/src/components/configuracoes/profissional-form-dialog.tsx`
- Create: `painel/src/components/configuracoes/profissionais-card.tsx`
- Modify: `painel/src/components/configuracoes/configuracoes-view.tsx`

**Interfaces:**
- Consumes: `fetchProfissionais`, `criarProfissional`, `atualizarProfissional`, tipos de `@/lib/api/profissionais` (Task 3); `SessaoExpiradaError` de `@/lib/api/sessao`.

**Conteúdo atual de `painel/src/components/configuracoes/configuracoes-view.tsx` (para referência do diff):**

```tsx
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HorarioDiaRow } from "./horario-dia-row";
import {
  CONFIGURACOES_INICIAIS,
  type ConfiguracoesClinica,
  type HorarioDia,
} from "@/lib/mock-data/configuracoes";

const TIPOS = [
  { value: "odontologica", label: "Odontológica" },
  { value: "estetica", label: "Estética" },
  { value: "outro", label: "Outro" },
];

export function ConfiguracoesView() {
  const [config, setConfig] = useState<ConfiguracoesClinica>(CONFIGURACOES_INICIAIS);

  function handleAlterarHorario(horarioAtualizado: HorarioDia) {
    setConfig((atual) => ({
      ...atual,
      horarioFuncionamento: atual.horarioFuncionamento.map((horario) =>
        horario.dia === horarioAtualizado.dia ? horarioAtualizado : horario,
      ),
    }));
  }

  function handleSalvar() {
    toast.success("Configurações salvas");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Dados da clínica e comportamento do agente de IA
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados da clínica</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="nome">Nome da clínica</Label>
              <Input
                id="nome"
                value={config.nome}
                onChange={(event) =>
                  setConfig((atual) => ({ ...atual, nome: event.target.value }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo</Label>
              <Select
                items={TIPOS}
                value={config.tipo}
                onValueChange={(tipo) =>
                  tipo &&
                  setConfig((atual) => ({
                    ...atual,
                    tipo: tipo as ConfiguracoesClinica["tipo"],
                  }))
                }
              >
                <SelectTrigger id="tipo" className="w-full">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((tipo) => (
                    <SelectItem key={tipo.value} value={tipo.value}>
                      {tipo.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">Número de WhatsApp conectado</Label>
            <div className="flex items-center gap-2">
              <Input id="whatsapp" value={config.telefoneWhatsapp} readOnly />
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                Conectado
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tom de voz do agente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="tomDeVoz">Prompt do agente</Label>
          <Textarea
            id="tomDeVoz"
            value={config.tomDeVoz}
            onChange={(event) =>
              setConfig((atual) => ({ ...atual, tomDeVoz: event.target.value }))
            }
            rows={4}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regras de agendamento</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="duracao">Duração padrão da consulta (minutos)</Label>
            <Input
              id="duracao"
              type="number"
              min={0}
              value={config.duracaoPadraoMinutos}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  duracaoPadraoMinutos: Number(event.target.value),
                }))
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="antecedencia">Antecedência mínima para agendar (horas)</Label>
            <Input
              id="antecedencia"
              type="number"
              min={0}
              value={config.antecedenciaMinimaHoras}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  antecedenciaMinimaHoras: Number(event.target.value),
                }))
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
        </CardHeader>
        <CardContent>
          {config.horarioFuncionamento.map((horario) => (
            <HorarioDiaRow key={horario.dia} horario={horario} onAlterar={handleAlterarHorario} />
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSalvar}>Salvar alterações</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Criar `painel/src/components/configuracoes/profissional-form-dialog.tsx` com o conteúdo completo abaixo**

```tsx
"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AtualizarProfissionalPayload,
  Profissional,
  SalvarProfissionalPayload,
} from "@/lib/api/profissionais";

const DIAS_SEMANA = [
  { value: "0", label: "Domingo" },
  { value: "1", label: "Segunda" },
  { value: "2", label: "Terça" },
  { value: "3", label: "Quarta" },
  { value: "4", label: "Quinta" },
  { value: "5", label: "Sexta" },
  { value: "6", label: "Sábado" },
];

interface BlocoFormulario {
  diaSemana: string;
  horaInicio: string;
  horaFim: string;
}

interface ProfissionalFormDialogProps {
  aberto: boolean;
  profissionalEditando: Profissional | null;
  onFechar: () => void;
  onCriar: (payload: SalvarProfissionalPayload) => Promise<void>;
  onEditar: (id: string, payload: AtualizarProfissionalPayload) => Promise<void>;
}

export function ProfissionalFormDialog({
  aberto,
  profissionalEditando,
  onFechar,
  onCriar,
  onEditar,
}: ProfissionalFormDialogProps) {
  const [nome, setNome] = useState("");
  const [especialidade, setEspecialidade] = useState("");
  const [blocos, setBlocos] = useState<BlocoFormulario[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setSalvando(false);

    if (profissionalEditando) {
      setNome(profissionalEditando.nome);
      setEspecialidade(profissionalEditando.especialidade);
      setBlocos(
        profissionalEditando.disponibilidade.map((bloco) => ({
          diaSemana: String(bloco.diaSemana),
          horaInicio: bloco.horaInicio,
          horaFim: bloco.horaFim,
        })),
      );
    } else {
      setNome("");
      setEspecialidade("");
      setBlocos([]);
    }
  }, [aberto, profissionalEditando]);

  function handleAdicionarBloco() {
    setBlocos((atual) => [...atual, { diaSemana: "1", horaInicio: "09:00", horaFim: "18:00" }]);
  }

  function handleRemoverBloco(indice: number) {
    setBlocos((atual) => atual.filter((_, i) => i !== indice));
  }

  function handleAlterarBloco(indice: number, campo: keyof BlocoFormulario, valor: string) {
    setBlocos((atual) =>
      atual.map((bloco, i) => (i === indice ? { ...bloco, [campo]: valor } : bloco)),
    );
  }

  async function handleSalvar() {
    const disponibilidade = blocos.map((bloco) => ({
      diaSemana: Number(bloco.diaSemana),
      horaInicio: bloco.horaInicio,
      horaFim: bloco.horaFim,
    }));

    setSalvando(true);
    try {
      if (profissionalEditando) {
        await onEditar(profissionalEditando.id, {
          nome: nome.trim(),
          especialidade: especialidade.trim(),
          disponibilidade,
        });
      } else {
        await onCriar({
          nome: nome.trim(),
          especialidade: especialidade.trim(),
          disponibilidade,
        });
      }
    } finally {
      setSalvando(false);
    }
  }

  const valido =
    nome.trim().length > 0 &&
    especialidade.trim().length > 0 &&
    blocos.every((bloco) => bloco.horaInicio && bloco.horaFim);

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {profissionalEditando ? "Editar profissional" : "Novo profissional"}
          </DialogTitle>
          <DialogDescription>
            Cadastre o profissional e os horários em que atende.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nome-profissional">Nome</Label>
            <Input
              id="nome-profissional"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              placeholder="Ex.: Dr. João Silva"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="especialidade-profissional">Especialidade</Label>
            <Input
              id="especialidade-profissional"
              value={especialidade}
              onChange={(event) => setEspecialidade(event.target.value)}
              placeholder="Ex.: Ortodontia"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Horários de atendimento</Label>
              <Button variant="outline" size="sm" onClick={handleAdicionarBloco}>
                <Plus className="h-4 w-4" />
                Adicionar horário
              </Button>
            </div>
            {blocos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum horário adicionado.</p>
            ) : (
              <div className="space-y-2">
                {blocos.map((bloco, indice) => (
                  <div key={indice} className="flex items-center gap-2">
                    <Select
                      items={DIAS_SEMANA}
                      value={bloco.diaSemana}
                      onValueChange={(valor) =>
                        valor && handleAlterarBloco(indice, "diaSemana", valor)
                      }
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DIAS_SEMANA.map((dia) => (
                          <SelectItem key={dia.value} value={dia.value}>
                            {dia.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="time"
                      value={bloco.horaInicio}
                      onChange={(event) =>
                        handleAlterarBloco(indice, "horaInicio", event.target.value)
                      }
                      className="w-28"
                      aria-label={`Início do horário ${indice + 1}`}
                    />
                    <span className="text-sm text-muted-foreground">até</span>
                    <Input
                      type="time"
                      value={bloco.horaFim}
                      onChange={(event) =>
                        handleAlterarBloco(indice, "horaFim", event.target.value)
                      }
                      className="w-28"
                      aria-label={`Fim do horário ${indice + 1}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoverBloco(indice)}
                      aria-label="Remover horário"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={handleSalvar} disabled={!valido || salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Criar `painel/src/components/configuracoes/profissionais-card.tsx` com o conteúdo completo abaixo**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  atualizarProfissional,
  criarProfissional,
  fetchProfissionais,
  type AtualizarProfissionalPayload,
  type Profissional,
  type SalvarProfissionalPayload,
} from "@/lib/api/profissionais";
import { SessaoExpiradaError } from "@/lib/api/sessao";
import { ProfissionalFormDialog } from "./profissional-form-dialog";

const DIAS_ABREVIADOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function formatarDisponibilidade(profissional: Profissional): string {
  if (profissional.disponibilidade.length === 0) return "Sem horários cadastrados";
  return profissional.disponibilidade
    .map((bloco) => `${DIAS_ABREVIADOS[bloco.diaSemana]} ${bloco.horaInicio}–${bloco.horaFim}`)
    .join(", ");
}

export function ProfissionaisCard() {
  const router = useRouter();
  const [profissionais, setProfissionais] = useState<Profissional[] | null>(null);
  const [erro, setErro] = useState(false);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [profissionalEditando, setProfissionalEditando] = useState<Profissional | null>(null);

  const carregarProfissionais = useCallback(() => {
    setErro(false);
    fetchProfissionais()
      .then(setProfissionais)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  useEffect(() => {
    carregarProfissionais();
  }, [carregarProfissionais]);

  function handleNovo() {
    setProfissionalEditando(null);
    setDialogAberto(true);
  }

  function handleEditar(profissional: Profissional) {
    setProfissionalEditando(profissional);
    setDialogAberto(true);
  }

  async function handleCriar(payload: SalvarProfissionalPayload) {
    try {
      await criarProfissional(payload);
      toast.success("Profissional adicionado");
      setDialogAberto(false);
      setProfissionalEditando(null);
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível criar o profissional");
    }
  }

  async function handleEditarSalvar(id: string, payload: AtualizarProfissionalPayload) {
    try {
      await atualizarProfissional(id, payload);
      toast.success("Profissional atualizado");
      setDialogAberto(false);
      setProfissionalEditando(null);
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível atualizar o profissional");
    }
  }

  async function handleAlternarAtivo(profissional: Profissional) {
    try {
      await atualizarProfissional(profissional.id, { ativo: !profissional.ativo });
      toast.success(profissional.ativo ? "Profissional desativado" : "Profissional reativado");
      carregarProfissionais();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível atualizar o profissional");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Profissionais</CardTitle>
        <Button size="sm" onClick={handleNovo}>
          <Plus className="h-4 w-4" />
          Novo profissional
        </Button>
      </CardHeader>
      <CardContent>
        {erro ? (
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar os profissionais.
          </p>
        ) : !profissionais ? (
          <p className="text-sm text-muted-foreground">Carregando...</p>
        ) : profissionais.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum profissional cadastrado ainda.</p>
        ) : (
          <div className="space-y-2">
            {profissionais.map((profissional) => (
              <div
                key={profissional.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{profissional.nome}</p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                        profissional.ativo
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {profissional.ativo ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {profissional.especialidade}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatarDisponibilidade(profissional)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleEditar(profissional)}
                    aria-label="Editar profissional"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleAlternarAtivo(profissional)}
                    aria-label={
                      profissional.ativo ? "Desativar profissional" : "Reativar profissional"
                    }
                  >
                    <Power className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ProfissionalFormDialog
        aberto={dialogAberto}
        profissionalEditando={profissionalEditando}
        onFechar={() => {
          setDialogAberto(false);
          setProfissionalEditando(null);
        }}
        onCriar={handleCriar}
        onEditar={handleEditarSalvar}
      />
    </Card>
  );
}
```

- [ ] **Step 3: Inserir `<ProfissionaisCard />` em `painel/src/components/configuracoes/configuracoes-view.tsx`**

Adicionar o import, junto aos demais imports de componentes locais:

```ts
import { ProfissionaisCard } from "./profissionais-card";
```

E inserir `<ProfissionaisCard />` entre o `Card` de "Regras de agendamento" e o `Card` de "Horário de funcionamento" (nenhum outro trecho do arquivo muda):

```tsx
      <Card>
        <CardHeader>
          <CardTitle>Regras de agendamento</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="duracao">Duração padrão da consulta (minutos)</Label>
            <Input
              id="duracao"
              type="number"
              min={0}
              value={config.duracaoPadraoMinutos}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  duracaoPadraoMinutos: Number(event.target.value),
                }))
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="antecedencia">Antecedência mínima para agendar (horas)</Label>
            <Input
              id="antecedencia"
              type="number"
              min={0}
              value={config.antecedenciaMinimaHoras}
              onChange={(event) =>
                setConfig((atual) => ({
                  ...atual,
                  antecedenciaMinimaHoras: Number(event.target.value),
                }))
              }
            />
          </div>
        </CardContent>
      </Card>

      <ProfissionaisCard />

      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
        </CardHeader>
```

- [ ] **Step 4: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 5: Commit**

```bash
git add painel/src/components/configuracoes/profissional-form-dialog.tsx painel/src/components/configuracoes/profissionais-card.tsx painel/src/components/configuracoes/configuracoes-view.tsx
git commit -m "feat: adicionar cadastro de profissionais na tela de configuracoes"
```

---

### Task 5: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre os novos endpoints**

Adicionar, próximo às seções já existentes, o seguinte bloco:

```markdown
### Profissionais e especialidades

A tela Configurações do painel agora tem uma seção de cadastro de
profissionais com dados reais: `GET/POST/PATCH /painel/profissionais`
listam, criam e atualizam profissionais (nome, especialidade, e
blocos de disponibilidade semanal — um profissional pode ter vários
blocos no mesmo dia). "Excluir" um profissional marca `ativo = false`
em vez de remover o cadastro — o restante da tela Configurações
continua mockado por enquanto.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar o cadastro de profissionais

1. Com o Postgres, o backend e o painel já rodando e login feito,
   abra Configurações e localize a seção "Profissionais".
2. Crie um profissional com pelo menos dois blocos de horário no
   mesmo dia da semana (ex.: terça de manhã e terça à noite) e
   confirme que ambos aparecem no resumo da lista depois de salvar.
3. Edite o profissional (mude nome, especialidade e os horários) e
   confirme que a mudança aparece na lista.
4. Desative o profissional e confirme que o badge muda para
   "Inativo"; reative e confirme que volta para "Ativo".
5. Confirme direto no banco
   (`SELECT * FROM profissionais; SELECT * FROM profissional_disponibilidade;`)
   que os dados batem com o que foi feito na tela.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: documentar cadastro de profissionais e checklist de verificacao"
```
