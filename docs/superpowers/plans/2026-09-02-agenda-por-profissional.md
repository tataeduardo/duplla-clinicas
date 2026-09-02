# Agenda por Profissional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vincular agendamentos a um profissional específico, com checagem real de conflito de horário (duração fixa de 30 min) e de disponibilidade cadastrada, e reorganizar a visão do dia da Agenda agrupando por profissional/especialidade.

**Architecture:** `agendamentos` ganha uma coluna `profissional_id` (nullable no banco, obrigatória na API). O backend calcula a janela ocupada de cada agendamento (30 min fixos) e roda duas checagens antes de criar/editar: conflito com outro agendamento não-cancelado do mesmo profissional, e se o horário cabe dentro de algum bloco de `profissional_disponibilidade`. O frontend ganha um seletor de profissional no formulário e agrupa a lista do dia por profissional.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS), Next.js App Router (client components), TypeScript.

**Spec:** `docs/superpowers/specs/2026-09-02-agenda-por-profissional-design.md`

## Global Constraints

- Duração fixa de **30 minutos** por agendamento, usada só para calcular sobreposição — não é um campo editável, é uma constante do backend (`DURACAO_PADRAO_MINUTOS`).
- Janela ocupada de um agendamento: `[dataHora, dataHora + 30min)`.
- **Conflito**: outro agendamento não-cancelado do MESMO `profissionalId`, cuja janela sobrepõe a nova. Como as durações são iguais e fixas, isso equivale a: existe outro agendamento do mesmo profissional com `|dataHoraExistente − dataHoraNova| < 30min`.
- **Disponibilidade**: o horário só é aceito se existir pelo menos um bloco em `profissional_disponibilidade` (mesmo profissional, mesmo `dia_semana`) cujo `hora_inicio <= horaDoAgendamento` E `hora_fim >= horaDoAgendamento + 30min`.
- As duas checagens rodam no `POST` (sempre) e no `PATCH` (só quando `dataHora` ou `profissionalId` estão sendo alterados). Na edição, a checagem de conflito exclui o próprio agendamento.
- `profissionalId` é obrigatório em toda criação nova de agendamento. Editar um agendamento legado (sem profissional) mudando `dataHora` exige informar `profissionalId` junto — sem profissional não há como validar conflito/disponibilidade.
- Toda query/mutação roda dentro de `withClinicaContext`. Resposta HTTP das rotas de escrita só é enviada DEPOIS que a transação resolve.
- Erros de conflito/disponibilidade retornam **409** com uma mensagem específica no corpo (`{ error: "..." }`), que o frontend deve exibir (não a mensagem genérica).
- Sem testes automatizados — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual real contra o Postgres (já rodando nesta máquina).
- Nenhuma mudança nas tabelas `profissionais`/`profissional_disponibilidade` — só leitura delas.

---

### Task 1: Schema e migration

**Files:**
- Modify: `server/src/db/schema.ts`
- Create: `db/migrations/0005_agendamentos_profissional.sql`

**Interfaces:**
- Produces: `agendamentos.profissionalId` (coluna Drizzle nova), consumida pela Task 2.

**Conteúdo atual de `server/src/db/schema.ts` (para referência do diff — só a tabela `agendamentos` muda, o resto do arquivo fica igual):**

```ts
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

- [ ] **Step 1: Atualizar a tabela `agendamentos` em `server/src/db/schema.ts`**

Substituir o bloco acima por (adiciona só o campo `profissionalId`, logo depois de `leadId`):

```ts
export const agendamentos = pgTable("agendamentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  profissionalId: uuid("profissional_id").references(() => profissionais.id, { onDelete: "set null" }),
  dataHora: timestamp("data_hora", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("confirmado"),
  observacoes: text("observacoes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

Nenhuma outra tabela do arquivo muda. Note que `agendamentos` é declarada ANTES de `profissionais` no arquivo — isso é seguro em Drizzle porque a referência (`() => profissionais.id`) é uma função, avaliada só quando necessário, não no momento da declaração (o mesmo padrão já é usado em outras FKs do arquivo, ex. `leadId` referenciando `leads` declarada depois de `clinicas`).

- [ ] **Step 2: Criar `db/migrations/0005_agendamentos_profissional.sql` com o conteúdo completo abaixo**

```sql
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS profissional_id UUID
    REFERENCES profissionais(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_agendamentos_profissional_id ON agendamentos(profissional_id);
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Aplicar a migration contra o banco local**

Run: `cd server && pnpm migrate`
Expected: saída mostra `apply 0005_agendamentos_profissional.sql` (as migrations anteriores aparecem como `skip ... (already applied)`).

- [ ] **Step 5: Commit**

```bash
git add server/src/db/schema.ts db/migrations/0005_agendamentos_profissional.sql
git commit -m "feat: adicionar profissional_id em agendamentos"
```

---

### Task 2: Checagem de conflito e disponibilidade nas rotas de agendamentos

**Files:**
- Modify: `server/src/routes/agendamentos.ts`

**Interfaces:**
- Consumes: `profissionais`, `profissionalDisponibilidade` de `../db/schema.js`; `type Tx` de `../db/tenant-context.js`.
- Produces: `GET /` agora retorna `{ ..., profissionalId, profissionalNome, especialidade }` (os dois últimos nullable); `POST /` exige `profissionalId` no body e retorna 409 em caso de conflito/indisponibilidade; `PATCH /:id` aceita `profissionalId` opcional e revalida quando `dataHora`/`profissionalId` mudam.

**Conteúdo atual de `server/src/routes/agendamentos.ts` (para referência do diff):**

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

    type ResultadoPost =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPost> => {
      let leadIdFinal: string;

      if (leadId) {
        if (typeof leadId !== "string") {
          return { tipo: "erro", status: 400, corpo: { error: "Campo 'leadId' inválido" } };
        }

        const [leadExistente] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));

        if (!leadExistente) {
          return { tipo: "erro", status: 404, corpo: { error: "Lead não encontrado" } };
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
          return {
            tipo: "erro",
            status: 400,
            corpo: { error: "'leadNovo' precisa de 'nome' e 'telefone'" },
          };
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

      return { tipo: "sucesso", id: agendamentoCriado.id };
    });

    if (resultado.tipo === "erro") {
      res.status(resultado.status).json(resultado.corpo);
      return;
    }

    res.status(201).json({ id: resultado.id });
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

    const agendamentoAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .update(agendamentos)
        .set(atualizacoes)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)))
        .returning({ id: agendamentos.id });

      return linha ?? null;
    });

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

- [ ] **Step 1: Substituir `server/src/routes/agendamentos.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { and, asc, eq, gt, gte, lt, ne } from "drizzle-orm";
import { agendamentos, leads, profissionais, profissionalDisponibilidade } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

const DURACAO_PADRAO_MINUTOS = 30;

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

async function verificarConflito(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  agendamentoIdExcluido?: string,
): Promise<boolean> {
  const janelaInicio = new Date(inicio.getTime() - DURACAO_PADRAO_MINUTOS * 60 * 1000);
  const janelaFim = new Date(inicio.getTime() + DURACAO_PADRAO_MINUTOS * 60 * 1000);

  const linhas = await tx
    .select({ id: agendamentos.id })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        eq(agendamentos.profissionalId, profissionalId),
        ne(agendamentos.status, "cancelado"),
        gt(agendamentos.dataHora, janelaInicio),
        lt(agendamentos.dataHora, janelaFim),
      ),
    );

  return linhas.some((linha) => linha.id !== agendamentoIdExcluido);
}

async function verificarDisponibilidade(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
): Promise<boolean> {
  const diaSemana = inicio.getDay();
  const pad = (valor: number) => String(valor).padStart(2, "0");
  const horaInicioStr = `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`;
  const fim = new Date(inicio.getTime() + DURACAO_PADRAO_MINUTOS * 60 * 1000);
  const horaFimStr = `${pad(fim.getHours())}:${pad(fim.getMinutes())}`;

  const blocos = await tx
    .select({
      horaInicio: profissionalDisponibilidade.horaInicio,
      horaFim: profissionalDisponibilidade.horaFim,
    })
    .from(profissionalDisponibilidade)
    .where(
      and(
        eq(profissionalDisponibilidade.clinicaId, clinicaId),
        eq(profissionalDisponibilidade.profissionalId, profissionalId),
        eq(profissionalDisponibilidade.diaSemana, diaSemana),
      ),
    );

  return blocos.some(
    (bloco) => bloco.horaInicio.slice(0, 5) <= horaInicioStr && bloco.horaFim.slice(0, 5) >= horaFimStr,
  );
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
          profissionalId: agendamentos.profissionalId,
          profissionalNome: profissionais.nome,
          especialidade: profissionais.especialidade,
          observacoes: agendamentos.observacoes,
          dataHora: agendamentos.dataHora,
          status: agendamentos.status,
        })
        .from(agendamentos)
        .innerJoin(leads, eq(agendamentos.leadId, leads.id))
        .leftJoin(profissionais, eq(agendamentos.profissionalId, profissionais.id))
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

    const { leadId, leadNovo, profissionalId, dataHora, observacoes } = req.body ?? {};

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

    if (typeof profissionalId !== "string" || !profissionalId.trim()) {
      res.status(400).json({ error: "Campo 'profissionalId' é obrigatório" });
      return;
    }

    type ResultadoPost =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPost> => {
      const [profissional] = await tx
        .select({ id: profissionais.id })
        .from(profissionais)
        .where(
          and(
            eq(profissionais.id, profissionalId),
            eq(profissionais.clinicaId, clinicaId),
            eq(profissionais.ativo, true),
          ),
        );

      if (!profissional) {
        return { tipo: "erro", status: 404, corpo: { error: "Profissional não encontrado" } };
      }

      const temConflito = await verificarConflito(tx, clinicaId, profissionalId, dataHoraParsed);
      if (temConflito) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "Profissional já tem agendamento nesse horário" },
        };
      }

      const disponivel = await verificarDisponibilidade(tx, clinicaId, profissionalId, dataHoraParsed);
      if (!disponivel) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "Fora do horário de atendimento do profissional" },
        };
      }

      let leadIdFinal: string;

      if (leadId) {
        if (typeof leadId !== "string") {
          return { tipo: "erro", status: 400, corpo: { error: "Campo 'leadId' inválido" } };
        }

        const [leadExistente] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));

        if (!leadExistente) {
          return { tipo: "erro", status: 404, corpo: { error: "Lead não encontrado" } };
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
          return {
            tipo: "erro",
            status: 400,
            corpo: { error: "'leadNovo' precisa de 'nome' e 'telefone'" },
          };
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
          profissionalId,
          dataHora: dataHoraParsed,
          observacoes: typeof observacoes === "string" ? observacoes : null,
          status: "confirmado",
        })
        .returning({ id: agendamentos.id });

      return { tipo: "sucesso", id: agendamentoCriado.id };
    });

    if (resultado.tipo === "erro") {
      res.status(resultado.status).json(resultado.corpo);
      return;
    }

    res.status(201).json({ id: resultado.id });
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
    const { dataHora, observacoes, status, profissionalId } = req.body ?? {};

    const atualizacoes: Partial<{
      dataHora: Date;
      observacoes: string | null;
      status: StatusAgendamento;
      profissionalId: string;
    }> = {};

    let dataHoraParsed: Date | undefined;
    if (dataHora !== undefined) {
      if (typeof dataHora !== "string") {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      dataHoraParsed = new Date(dataHora);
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

    if (profissionalId !== undefined) {
      if (typeof profissionalId !== "string" || !profissionalId.trim()) {
        res.status(400).json({ error: "Campo 'profissionalId' inválido" });
        return;
      }
      atualizacoes.profissionalId = profissionalId;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    type ResultadoPatch =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPatch> => {
      const [existente] = await tx
        .select({
          id: agendamentos.id,
          dataHora: agendamentos.dataHora,
          profissionalId: agendamentos.profissionalId,
        })
        .from(agendamentos)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)));

      if (!existente) {
        return { tipo: "erro", status: 404, corpo: { error: "Agendamento não encontrado" } };
      }

      const precisaRevalidar = dataHoraParsed !== undefined || profissionalId !== undefined;

      if (precisaRevalidar) {
        const profissionalIdEfetivo = atualizacoes.profissionalId ?? existente.profissionalId;
        const dataHoraEfetiva = dataHoraParsed ?? existente.dataHora;

        if (!profissionalIdEfetivo) {
          return {
            tipo: "erro",
            status: 400,
            corpo: { error: "Informe 'profissionalId' para alterar a data deste agendamento" },
          };
        }

        const [profissional] = await tx
          .select({ id: profissionais.id })
          .from(profissionais)
          .where(
            and(
              eq(profissionais.id, profissionalIdEfetivo),
              eq(profissionais.clinicaId, clinicaId),
              eq(profissionais.ativo, true),
            ),
          );

        if (!profissional) {
          return { tipo: "erro", status: 404, corpo: { error: "Profissional não encontrado" } };
        }

        const temConflito = await verificarConflito(
          tx,
          clinicaId,
          profissionalIdEfetivo,
          dataHoraEfetiva,
          id,
        );
        if (temConflito) {
          return {
            tipo: "erro",
            status: 409,
            corpo: { error: "Profissional já tem agendamento nesse horário" },
          };
        }

        const disponivel = await verificarDisponibilidade(
          tx,
          clinicaId,
          profissionalIdEfetivo,
          dataHoraEfetiva,
        );
        if (!disponivel) {
          return {
            tipo: "erro",
            status: 409,
            corpo: { error: "Fora do horário de atendimento do profissional" },
          };
        }
      }

      await tx
        .update(agendamentos)
        .set(atualizacoes)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)));

      return { tipo: "sucesso", id: existente.id };
    });

    if (resultado.tipo === "erro") {
      res.status(resultado.status).json(resultado.corpo);
      return;
    }

    res.json({ id: resultado.id });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Commit**

```bash
git add server/src/routes/agendamentos.ts
git commit -m "feat: checar conflito e disponibilidade de profissional ao criar/editar agendamento"
```

---

### Task 3: Módulo de API do painel

**Files:**
- Modify: `painel/src/lib/api/agendamentos.ts`

**Interfaces:**
- Produces: `Agendamento` (com `profissionalId`/`profissionalNome`/`especialidade` novos, nullable); `CriarAgendamentoPayload` (com `profissionalId` obrigatório); `AtualizarAgendamentoPayload` (com `profissionalId` opcional). Consumidos pela Task 4.

**Conteúdo atual de `painel/src/lib/api/agendamentos.ts` (para referência do diff):**

```ts
import { SessaoExpiradaError } from "./sessao";

export type StatusAgendamento = "confirmado" | "cancelado" | "concluido";

export interface Agendamento {
  id: string;
  leadId: string;
  leadNome: string | null;
  observacoes: string | null;
  dataHora: string;
  status: StatusAgendamento;
}

export type CriarAgendamentoPayload =
  | { leadId: string; dataHora: string; observacoes: string }
  | { leadNovo: { nome: string; telefone: string }; dataHora: string; observacoes: string };

export interface AtualizarAgendamentoPayload {
  dataHora?: string;
  observacoes?: string | null;
  status?: StatusAgendamento;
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

export async function fetchAgendamentos(mes: string): Promise<Agendamento[]> {
  const resposta = await fetch(`/api/painel/agendamentos?mes=${encodeURIComponent(mes)}`);
  return tratarResposta<Agendamento[]>(resposta, "Não foi possível carregar os agendamentos");
}

export async function criarAgendamento(
  payload: CriarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/agendamentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o agendamento");
}

export async function atualizarAgendamento(
  id: string,
  payload: AtualizarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/agendamentos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o agendamento");
}
```

- [ ] **Step 1: Substituir `painel/src/lib/api/agendamentos.ts` pelo conteúdo completo abaixo**

```ts
import { SessaoExpiradaError } from "./sessao";

export type StatusAgendamento = "confirmado" | "cancelado" | "concluido";

export interface Agendamento {
  id: string;
  leadId: string;
  leadNome: string | null;
  profissionalId: string | null;
  profissionalNome: string | null;
  especialidade: string | null;
  observacoes: string | null;
  dataHora: string;
  status: StatusAgendamento;
}

export type CriarAgendamentoPayload = { profissionalId: string; dataHora: string; observacoes: string } & (
  | { leadId: string }
  | { leadNovo: { nome: string; telefone: string } }
);

export interface AtualizarAgendamentoPayload {
  dataHora?: string;
  profissionalId?: string;
  observacoes?: string | null;
  status?: StatusAgendamento;
}

async function tratarResposta<T>(resposta: Response, mensagemErro: string): Promise<T> {
  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    const mensagem =
      corpo && typeof corpo === "object" && typeof (corpo as { error?: unknown }).error === "string"
        ? (corpo as { error: string }).error
        : mensagemErro;
    throw new Error(mensagem);
  }

  return resposta.json();
}

export async function fetchAgendamentos(mes: string): Promise<Agendamento[]> {
  const resposta = await fetch(`/api/painel/agendamentos?mes=${encodeURIComponent(mes)}`);
  return tratarResposta<Agendamento[]>(resposta, "Não foi possível carregar os agendamentos");
}

export async function criarAgendamento(
  payload: CriarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/agendamentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o agendamento");
}

export async function atualizarAgendamento(
  id: string,
  payload: AtualizarAgendamentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/agendamentos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o agendamento");
}
```

Note: `CriarAgendamentoPayload` mudou de forma (era uma union de dois objetos completos; agora é `{ profissionalId, dataHora, observacoes }` intersectado com a union `{ leadId } | { leadNovo }`) — isso evita repetir `profissionalId`/`dataHora`/`observacoes` nos dois ramos da union, mas o formato de uso no componente que a consome (Task 4) continua o mesmo: um objeto só, com todos os campos.

`tratarResposta` agora tenta ler `{ error: "..." }` do corpo da resposta quando `!resposta.ok`, propagando a mensagem específica do backend (necessário para mostrar "Profissional já tem agendamento nesse horário" em vez de uma mensagem genérica) — se o corpo não puder ser lido como JSON, cai de volta na `mensagemErro` genérica.

- [ ] **Step 2: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: o ÚNICO erro remanescente deve estar em `painel/src/components/agenda/agendamento-form-dialog.tsx` (que ainda não passa `profissionalId` nem lida com o novo formato de `CriarAgendamentoPayload` — será corrigido na Task 4). Se aparecer QUALQUER outro erro fora desse arquivo, investigue e corrija antes de prosseguir.

- [ ] **Step 3: Commit**

```bash
git add painel/src/lib/api/agendamentos.ts
git commit -m "feat: adicionar profissional ao contrato de API de agendamentos e propagar mensagem de erro especifica"
```

---

### Task 4: Seletor de profissional no formulário e agrupamento por profissional na visão do dia

**Files:**
- Modify: `painel/src/components/agenda/agendamento-form-dialog.tsx`
- Modify: `painel/src/components/agenda/dia-detalhe-dialog.tsx`
- Modify: `painel/src/components/agenda/calendario-mensal.tsx`

**Interfaces:**
- Consumes: `Profissional`, `fetchProfissionais` de `@/lib/api/profissionais` (já existentes, do ciclo anterior); `Agendamento`, `CriarAgendamentoPayload`, `AtualizarAgendamentoPayload` de `@/lib/api/agendamentos` (Task 3).

**Conteúdo atual de `painel/src/components/agenda/agendamento-form-dialog.tsx` (para referência do diff):**

```tsx
"use client";

import { useEffect, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Lead } from "@/lib/api/leads";
import type {
  Agendamento,
  AtualizarAgendamentoPayload,
  CriarAgendamentoPayload,
  StatusAgendamento,
} from "@/lib/api/agendamentos";

const STATUS_ITEMS: { value: StatusAgendamento; label: string }[] = [
  { value: "confirmado", label: "Confirmado" },
  { value: "cancelado", label: "Cancelado" },
  { value: "concluido", label: "Concluído" },
];

function paraDatetimeLocal(data: Date): string {
  const pad = (valor: number) => String(valor).padStart(2, "0");
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}T${pad(data.getHours())}:${pad(data.getMinutes())}`;
}

interface AgendamentoFormDialogProps {
  aberto: boolean;
  agendamentoEditando: Agendamento | null;
  dataInicial: Date | null;
  leads: Lead[];
  onFechar: () => void;
  onCriar: (payload: CriarAgendamentoPayload) => Promise<void>;
  onEditar: (id: string, payload: AtualizarAgendamentoPayload) => Promise<void>;
}

export function AgendamentoFormDialog({
  aberto,
  agendamentoEditando,
  dataInicial,
  leads,
  onFechar,
  onCriar,
  onEditar,
}: AgendamentoFormDialogProps) {
  const [dataHoraTexto, setDataHoraTexto] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [leadId, setLeadId] = useState("");
  const [modoNovoLead, setModoNovoLead] = useState(false);
  const [novoLeadNome, setNovoLeadNome] = useState("");
  const [novoLeadTelefone, setNovoLeadTelefone] = useState("");
  const [status, setStatus] = useState<StatusAgendamento>("confirmado");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;

    setSalvando(false);

    if (agendamentoEditando) {
      setDataHoraTexto(paraDatetimeLocal(new Date(agendamentoEditando.dataHora)));
      setObservacoes(agendamentoEditando.observacoes ?? "");
      setLeadId(agendamentoEditando.leadId);
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setStatus(agendamentoEditando.status);
    } else {
      setDataHoraTexto(paraDatetimeLocal(dataInicial ?? new Date()));
      setObservacoes("");
      setLeadId("");
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setStatus("confirmado");
    }
  }, [aberto, agendamentoEditando, dataInicial]);

  async function handleSalvar() {
    const dataHoraIso = new Date(dataHoraTexto).toISOString();
    setSalvando(true);
    try {
      if (agendamentoEditando) {
        await onEditar(agendamentoEditando.id, {
          dataHora: dataHoraIso,
          observacoes: observacoes.trim() || null,
          status,
        });
        return;
      }

      if (modoNovoLead) {
        await onCriar({
          leadNovo: { nome: novoLeadNome.trim(), telefone: novoLeadTelefone.trim() },
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      } else {
        await onCriar({
          leadId,
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      }
    } finally {
      setSalvando(false);
    }
  }

  const valido =
    dataHoraTexto.length > 0 &&
    (agendamentoEditando
      ? true
      : modoNovoLead
        ? novoLeadNome.trim().length > 0 && novoLeadTelefone.trim().length > 0
        : leadId.length > 0);

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {agendamentoEditando ? "Editar agendamento" : "Novo agendamento"}
          </DialogTitle>
          <DialogDescription>
            {agendamentoEditando
              ? "Atualize os dados do agendamento."
              : "Escolha um lead já cadastrado ou cadastre um novo para este agendamento."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!agendamentoEditando && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Lead</Label>
                <button
                  type="button"
                  className="text-xs font-medium text-brand-magenta hover:underline"
                  onClick={() => setModoNovoLead((atual) => !atual)}
                >
                  {modoNovoLead ? "Escolher lead existente" : "Cadastrar novo lead"}
                </button>
              </div>
              {modoNovoLead ? (
                <div className="space-y-2">
                  <Input
                    value={novoLeadNome}
                    onChange={(event) => setNovoLeadNome(event.target.value)}
                    placeholder="Nome do lead"
                    aria-label="Nome do novo lead"
                  />
                  <Input
                    value={novoLeadTelefone}
                    onChange={(event) => setNovoLeadTelefone(event.target.value)}
                    placeholder="Telefone (com DDD)"
                    aria-label="Telefone do novo lead"
                  />
                </div>
              ) : (
                <Select
                  items={leads.map((lead) => ({
                    value: lead.id,
                    label: lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone,
                  }))}
                  value={leadId}
                  onValueChange={(value) => setLeadId(value ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione um lead" />
                  </SelectTrigger>
                  <SelectContent>
                    {leads.map((lead) => (
                      <SelectItem key={lead.id} value={lead.id}>
                        {lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="data-hora">Data e hora</Label>
            <Input
              id="data-hora"
              type="datetime-local"
              value={dataHoraTexto}
              onChange={(event) => setDataHoraTexto(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              value={observacoes}
              onChange={(event) => setObservacoes(event.target.value)}
              placeholder="Ex.: primeira consulta, trazer exames anteriores"
              rows={3}
            />
          </div>
          {agendamentoEditando && (
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                items={STATUS_ITEMS}
                value={status}
                onValueChange={(value) => value && setStatus(value as StatusAgendamento)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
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

**Conteúdo atual de `painel/src/components/agenda/dia-detalhe-dialog.tsx` (para referência do diff):**

```tsx
"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/api/agendamentos";
import { formatarHorario } from "./calendario-utils";

function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const STATUS_LABEL: Record<Agendamento["status"], string> = {
  confirmado: "Confirmado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

interface DiaDetalheDialogProps {
  data: Date | null;
  agendamentos: Agendamento[];
  onFechar: () => void;
  onNovo: () => void;
  onEditar: (agendamento: Agendamento) => void;
  onExcluir: (agendamento: Agendamento) => void;
}

export function DiaDetalheDialog({
  data,
  agendamentos,
  onFechar,
  onNovo,
  onEditar,
  onExcluir,
}: DiaDetalheDialogProps) {
  return (
    <Dialog open={data !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{data ? formatarData(data) : ""}</DialogTitle>
        </DialogHeader>
        {agendamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum agendamento neste dia.</p>
        ) : (
          <ul className="space-y-2">
            {agendamentos.map((agendamento) => (
              <li
                key={agendamento.id}
                className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">
                      {agendamento.leadNome ?? "Lead sem nome"}
                    </p>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                        agendamento.status === "cancelado" &&
                          "bg-muted text-muted-foreground",
                        agendamento.status === "concluido" &&
                          "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                        agendamento.status === "confirmado" &&
                          "bg-brand-magenta/10 text-brand-magenta",
                      )}
                    >
                      {STATUS_LABEL[agendamento.status]}
                    </span>
                  </div>
                  {agendamento.observacoes && (
                    <p className="truncate text-muted-foreground">{agendamento.observacoes}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 font-medium text-brand-magenta">
                    {formatarHorario(agendamento.dataHora)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Editar agendamento"
                    onClick={() => onEditar(agendamento)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Excluir agendamento"
                    onClick={() => onExcluir(agendamento)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" className="w-full" onClick={onNovo}>
            <Plus className="h-4 w-4" />
            Novo agendamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

**Conteúdo atual de `painel/src/components/agenda/calendario-mensal.tsx` (para referência do diff):**

```tsx
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DiaCelula } from "./dia-celula";
import { DiaDetalheDialog } from "./dia-detalhe-dialog";
import { AgendamentoFormDialog } from "./agendamento-form-dialog";
import { ExcluirAgendamentoAlertDialog } from "./excluir-agendamento-alert-dialog";
import {
  agruparPorDia,
  formatarChaveDia,
  formatarMesParaApi,
  getDiasDaGrade,
} from "./calendario-utils";
import {
  atualizarAgendamento,
  criarAgendamento,
  fetchAgendamentos,
  type Agendamento,
  type AtualizarAgendamentoPayload,
  type CriarAgendamentoPayload,
} from "@/lib/api/agendamentos";
import { fetchLeads, type Lead } from "@/lib/api/leads";
import { SessaoExpiradaError } from "@/lib/api/sessao";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function inicioDoMes(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), 1);
}

export function CalendarioMensal() {
  const router = useRouter();
  const [agendamentos, setAgendamentos] = useState<Agendamento[] | null>(null);
  const [erro, setErro] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [mesReferencia, setMesReferencia] = useState(() => inicioDoMes(new Date()));
  const [diaSelecionado, setDiaSelecionado] = useState<Date | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [agendamentoEditando, setAgendamentoEditando] = useState<Agendamento | null>(null);
  const [dataInicialForm, setDataInicialForm] = useState<Date | null>(null);
  const [agendamentoExcluindo, setAgendamentoExcluindo] = useState<Agendamento | null>(null);

  const requisicaoAtualRef = useRef(0);

  const carregarMes = useCallback(
    (mes: Date) => {
      const idRequisicao = ++requisicaoAtualRef.current;
      setAgendamentos(null);
      setErro(false);
      fetchAgendamentos(formatarMesParaApi(mes))
        .then((dados) => {
          if (requisicaoAtualRef.current !== idRequisicao) return;
          setAgendamentos(dados);
        })
        .catch((err) => {
          if (requisicaoAtualRef.current !== idRequisicao) return;
          if (err instanceof SessaoExpiradaError) {
            router.push("/login");
            return;
          }
          setErro(true);
        });
    },
    [router],
  );

  useEffect(() => {
    carregarMes(mesReferencia);
  }, [mesReferencia, carregarMes]);

  useEffect(() => {
    fetchLeads()
      .then(setLeads)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
        }
      });
  }, [router]);

  const diasDaGrade = useMemo(() => getDiasDaGrade(mesReferencia), [mesReferencia]);
  const agendamentosPorDia = useMemo(
    () => agruparPorDia(agendamentos ?? []),
    [agendamentos],
  );

  function irParaMesAnterior() {
    setMesReferencia((atual) => new Date(atual.getFullYear(), atual.getMonth() - 1, 1));
  }

  function irParaProximoMes() {
    setMesReferencia((atual) => new Date(atual.getFullYear(), atual.getMonth() + 1, 1));
  }

  function irParaHoje() {
    setMesReferencia(inicioDoMes(new Date()));
  }

  function handleNovoAgendamento() {
    const dataBase = diaSelecionado ?? new Date();
    setDiaSelecionado(null);
    setAgendamentoEditando(null);
    setDataInicialForm(dataBase);
    setFormAberto(true);
  }

  function handleEditarAgendamento(agendamento: Agendamento) {
    setDiaSelecionado(null);
    setAgendamentoEditando(agendamento);
    setDataInicialForm(null);
    setFormAberto(true);
  }

  function handleFecharForm() {
    setFormAberto(false);
    setAgendamentoEditando(null);
    setDataInicialForm(null);
  }

  async function handleCriar(payload: CriarAgendamentoPayload) {
    try {
      await criarAgendamento(payload);
      toast.success("Agendamento criado");
      handleFecharForm();
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível criar o agendamento");
    }
  }

  async function handleEditar(id: string, payload: AtualizarAgendamentoPayload) {
    try {
      await atualizarAgendamento(id, payload);
      toast.success("Agendamento atualizado");
      handleFecharForm();
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível atualizar o agendamento");
    }
  }

  async function handleConfirmarExclusao() {
    if (!agendamentoExcluindo) return;
    try {
      await atualizarAgendamento(agendamentoExcluindo.id, { status: "cancelado" });
      toast.success("Agendamento excluído");
      setAgendamentoExcluindo(null);
      carregarMes(mesReferencia);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível excluir o agendamento");
    }
  }

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar a agenda.
      </div>
    );
  }

  if (!agendamentos) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando agenda...
      </div>
    );
  }

  const agendamentosDoDiaSelecionado = diaSelecionado
    ? (agendamentosPorDia.get(formatarChaveDia(diaSelecionado)) ?? [])
    : [];

  return (
    <div className="rounded-lg border bg-background">
      <div className="flex items-center justify-between border-b p-4">
        <h2 className="text-lg font-semibold capitalize">
          {mesReferencia.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </h2>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={irParaHoje}>
            Hoje
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={irParaMesAnterior}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={irParaProximoMes}
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-l border-t">
        {DIAS_SEMANA.map((dia) => (
          <div
            key={dia}
            className="border-b border-r bg-muted/30 p-2 text-center text-xs font-medium text-muted-foreground"
          >
            {dia}
          </div>
        ))}
        {diasDaGrade.map((dia) => (
          <DiaCelula
            key={dia.toISOString()}
            data={dia}
            mesReferencia={mesReferencia}
            agendamentosDoDia={agendamentosPorDia.get(formatarChaveDia(dia)) ?? []}
            onAbrirDetalhe={setDiaSelecionado}
          />
        ))}
      </div>
      <DiaDetalheDialog
        data={diaSelecionado}
        agendamentos={agendamentosDoDiaSelecionado}
        onFechar={() => setDiaSelecionado(null)}
        onNovo={handleNovoAgendamento}
        onEditar={handleEditarAgendamento}
        onExcluir={(agendamento) => {
          setDiaSelecionado(null);
          setAgendamentoExcluindo(agendamento);
        }}
      />
      <AgendamentoFormDialog
        aberto={formAberto}
        agendamentoEditando={agendamentoEditando}
        dataInicial={dataInicialForm}
        leads={leads}
        onFechar={handleFecharForm}
        onCriar={handleCriar}
        onEditar={handleEditar}
      />
      <ExcluirAgendamentoAlertDialog
        agendamento={agendamentoExcluindo}
        onCancelar={() => setAgendamentoExcluindo(null)}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  );
}
```

- [ ] **Step 1: Substituir `painel/src/components/agenda/agendamento-form-dialog.tsx` pelo conteúdo completo abaixo**

```tsx
"use client";

import { useEffect, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Lead } from "@/lib/api/leads";
import type { Profissional } from "@/lib/api/profissionais";
import type {
  Agendamento,
  AtualizarAgendamentoPayload,
  CriarAgendamentoPayload,
  StatusAgendamento,
} from "@/lib/api/agendamentos";

const STATUS_ITEMS: { value: StatusAgendamento; label: string }[] = [
  { value: "confirmado", label: "Confirmado" },
  { value: "cancelado", label: "Cancelado" },
  { value: "concluido", label: "Concluído" },
];

function paraDatetimeLocal(data: Date): string {
  const pad = (valor: number) => String(valor).padStart(2, "0");
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}T${pad(data.getHours())}:${pad(data.getMinutes())}`;
}

interface AgendamentoFormDialogProps {
  aberto: boolean;
  agendamentoEditando: Agendamento | null;
  dataInicial: Date | null;
  leads: Lead[];
  profissionais: Profissional[];
  onFechar: () => void;
  onCriar: (payload: CriarAgendamentoPayload) => Promise<void>;
  onEditar: (id: string, payload: AtualizarAgendamentoPayload) => Promise<void>;
}

export function AgendamentoFormDialog({
  aberto,
  agendamentoEditando,
  dataInicial,
  leads,
  profissionais,
  onFechar,
  onCriar,
  onEditar,
}: AgendamentoFormDialogProps) {
  const [dataHoraTexto, setDataHoraTexto] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [leadId, setLeadId] = useState("");
  const [modoNovoLead, setModoNovoLead] = useState(false);
  const [novoLeadNome, setNovoLeadNome] = useState("");
  const [novoLeadTelefone, setNovoLeadTelefone] = useState("");
  const [profissionalId, setProfissionalId] = useState("");
  const [status, setStatus] = useState<StatusAgendamento>("confirmado");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;

    setSalvando(false);

    if (agendamentoEditando) {
      setDataHoraTexto(paraDatetimeLocal(new Date(agendamentoEditando.dataHora)));
      setObservacoes(agendamentoEditando.observacoes ?? "");
      setLeadId(agendamentoEditando.leadId);
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setProfissionalId(agendamentoEditando.profissionalId ?? "");
      setStatus(agendamentoEditando.status);
    } else {
      setDataHoraTexto(paraDatetimeLocal(dataInicial ?? new Date()));
      setObservacoes("");
      setLeadId("");
      setModoNovoLead(false);
      setNovoLeadNome("");
      setNovoLeadTelefone("");
      setProfissionalId("");
      setStatus("confirmado");
    }
  }, [aberto, agendamentoEditando, dataInicial]);

  async function handleSalvar() {
    const dataHoraIso = new Date(dataHoraTexto).toISOString();
    setSalvando(true);
    try {
      if (agendamentoEditando) {
        await onEditar(agendamentoEditando.id, {
          dataHora: dataHoraIso,
          profissionalId,
          observacoes: observacoes.trim() || null,
          status,
        });
        return;
      }

      if (modoNovoLead) {
        await onCriar({
          leadNovo: { nome: novoLeadNome.trim(), telefone: novoLeadTelefone.trim() },
          profissionalId,
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      } else {
        await onCriar({
          leadId,
          profissionalId,
          dataHora: dataHoraIso,
          observacoes: observacoes.trim(),
        });
      }
    } finally {
      setSalvando(false);
    }
  }

  const valido =
    dataHoraTexto.length > 0 &&
    profissionalId.length > 0 &&
    (agendamentoEditando
      ? true
      : modoNovoLead
        ? novoLeadNome.trim().length > 0 && novoLeadTelefone.trim().length > 0
        : leadId.length > 0);

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {agendamentoEditando ? "Editar agendamento" : "Novo agendamento"}
          </DialogTitle>
          <DialogDescription>
            {agendamentoEditando
              ? "Atualize os dados do agendamento."
              : "Escolha um lead já cadastrado ou cadastre um novo para este agendamento."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!agendamentoEditando && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Lead</Label>
                <button
                  type="button"
                  className="text-xs font-medium text-brand-magenta hover:underline"
                  onClick={() => setModoNovoLead((atual) => !atual)}
                >
                  {modoNovoLead ? "Escolher lead existente" : "Cadastrar novo lead"}
                </button>
              </div>
              {modoNovoLead ? (
                <div className="space-y-2">
                  <Input
                    value={novoLeadNome}
                    onChange={(event) => setNovoLeadNome(event.target.value)}
                    placeholder="Nome do lead"
                    aria-label="Nome do novo lead"
                  />
                  <Input
                    value={novoLeadTelefone}
                    onChange={(event) => setNovoLeadTelefone(event.target.value)}
                    placeholder="Telefone (com DDD)"
                    aria-label="Telefone do novo lead"
                  />
                </div>
              ) : (
                <Select
                  items={leads.map((lead) => ({
                    value: lead.id,
                    label: lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone,
                  }))}
                  value={leadId}
                  onValueChange={(value) => setLeadId(value ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione um lead" />
                  </SelectTrigger>
                  <SelectContent>
                    {leads.map((lead) => (
                      <SelectItem key={lead.id} value={lead.id}>
                        {lead.nome ? `${lead.nome} — ${lead.telefone}` : lead.telefone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="profissional">Profissional</Label>
            <Select
              items={profissionais.map((profissional) => ({
                value: profissional.id,
                label: `${profissional.nome} — ${profissional.especialidade}`,
              }))}
              value={profissionalId}
              onValueChange={(value) => setProfissionalId(value ?? "")}
            >
              <SelectTrigger id="profissional" className="w-full">
                <SelectValue placeholder="Selecione um profissional" />
              </SelectTrigger>
              <SelectContent>
                {profissionais.map((profissional) => (
                  <SelectItem key={profissional.id} value={profissional.id}>
                    {profissional.nome} — {profissional.especialidade}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-hora">Data e hora</Label>
            <Input
              id="data-hora"
              type="datetime-local"
              value={dataHoraTexto}
              onChange={(event) => setDataHoraTexto(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              value={observacoes}
              onChange={(event) => setObservacoes(event.target.value)}
              placeholder="Ex.: primeira consulta, trazer exames anteriores"
              rows={3}
            />
          </div>
          {agendamentoEditando && (
            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                items={STATUS_ITEMS}
                value={status}
                onValueChange={(value) => value && setStatus(value as StatusAgendamento)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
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

Note: editar QUALQUER agendamento (inclusive um antigo, sem profissional) passa a exigir escolher um profissional — o formulário sempre mostra e exige esse campo, tanto para criar quanto para editar. Isso é intencional: sem profissional não há como o backend validar conflito/disponibilidade ao salvar uma mudança de data.

- [ ] **Step 2: Substituir `painel/src/components/agenda/dia-detalhe-dialog.tsx` pelo conteúdo completo abaixo**

```tsx
"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/api/agendamentos";
import { formatarHorario } from "./calendario-utils";

function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

const STATUS_LABEL: Record<Agendamento["status"], string> = {
  confirmado: "Confirmado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

interface GrupoProfissional {
  chave: string;
  titulo: string;
  agendamentos: Agendamento[];
}

function agruparPorProfissional(agendamentos: Agendamento[]): GrupoProfissional[] {
  const grupos = new Map<string, GrupoProfissional>();

  for (const agendamento of agendamentos) {
    const chave = agendamento.profissionalId ?? "sem-profissional";
    const titulo = agendamento.profissionalNome
      ? `${agendamento.profissionalNome} — ${agendamento.especialidade}`
      : "Sem profissional";

    const grupo = grupos.get(chave) ?? { chave, titulo, agendamentos: [] };
    grupo.agendamentos.push(agendamento);
    grupos.set(chave, grupo);
  }

  const listaGrupos = Array.from(grupos.values());

  listaGrupos.sort((a, b) => {
    if (a.chave === "sem-profissional") return 1;
    if (b.chave === "sem-profissional") return -1;
    return a.titulo.localeCompare(b.titulo);
  });

  for (const grupo of listaGrupos) {
    grupo.agendamentos.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  }

  return listaGrupos;
}

interface DiaDetalheDialogProps {
  data: Date | null;
  agendamentos: Agendamento[];
  onFechar: () => void;
  onNovo: () => void;
  onEditar: (agendamento: Agendamento) => void;
  onExcluir: (agendamento: Agendamento) => void;
}

export function DiaDetalheDialog({
  data,
  agendamentos,
  onFechar,
  onNovo,
  onEditar,
  onExcluir,
}: DiaDetalheDialogProps) {
  const grupos = agruparPorProfissional(agendamentos);

  return (
    <Dialog open={data !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{data ? formatarData(data) : ""}</DialogTitle>
        </DialogHeader>
        {agendamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum agendamento neste dia.</p>
        ) : (
          <div className="space-y-4">
            {grupos.map((grupo) => (
              <div key={grupo.chave} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase text-muted-foreground">
                  {grupo.titulo}
                </h3>
                <ul className="space-y-2">
                  {grupo.agendamentos.map((agendamento) => (
                    <li
                      key={agendamento.id}
                      className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium">
                            {agendamento.leadNome ?? "Lead sem nome"}
                          </p>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                              agendamento.status === "cancelado" &&
                                "bg-muted text-muted-foreground",
                              agendamento.status === "concluido" &&
                                "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                              agendamento.status === "confirmado" &&
                                "bg-brand-magenta/10 text-brand-magenta",
                            )}
                          >
                            {STATUS_LABEL[agendamento.status]}
                          </span>
                        </div>
                        {agendamento.observacoes && (
                          <p className="truncate text-muted-foreground">
                            {agendamento.observacoes}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-1 font-medium text-brand-magenta">
                          {formatarHorario(agendamento.dataHora)}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Editar agendamento"
                          onClick={() => onEditar(agendamento)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Excluir agendamento"
                          onClick={() => onExcluir(agendamento)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" className="w-full" onClick={onNovo}>
            <Plus className="h-4 w-4" />
            Novo agendamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Atualizar `painel/src/components/agenda/calendario-mensal.tsx`**

Adicionar o import de `fetchProfissionais`/`Profissional`, junto aos demais imports de `@/lib/api`:

```ts
import { fetchProfissionais, type Profissional } from "@/lib/api/profissionais";
```

Adicionar um novo estado, junto aos outros `useState`:

```ts
const [profissionais, setProfissionais] = useState<Profissional[]>([]);
```

Adicionar um novo `useEffect` para buscar profissionais, logo depois do `useEffect` que busca leads:

```ts
useEffect(() => {
  fetchProfissionais()
    .then(setProfissionais)
    .catch((err) => {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
      }
    });
}, [router]);
```

E passar `profissionais` (só os ativos) para `AgendamentoFormDialog`, trocando:

```tsx
      <AgendamentoFormDialog
        aberto={formAberto}
        agendamentoEditando={agendamentoEditando}
        dataInicial={dataInicialForm}
        leads={leads}
        onFechar={handleFecharForm}
        onCriar={handleCriar}
        onEditar={handleEditar}
      />
```

por:

```tsx
      <AgendamentoFormDialog
        aberto={formAberto}
        agendamentoEditando={agendamentoEditando}
        dataInicial={dataInicialForm}
        leads={leads}
        profissionais={profissionais.filter((profissional) => profissional.ativo)}
        onFechar={handleFecharForm}
        onCriar={handleCriar}
        onEditar={handleEditar}
      />
```

Nenhuma outra linha do arquivo muda.

- [ ] **Step 4: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 5: Commit**

```bash
git add painel/src/components/agenda/agendamento-form-dialog.tsx painel/src/components/agenda/dia-detalhe-dialog.tsx painel/src/components/agenda/calendario-mensal.tsx
git commit -m "feat: selecionar profissional no formulario de agendamento e agrupar visao do dia por profissional"
```

---

### Task 5: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre a checagem de conflito e disponibilidade**

Adicionar, próximo às seções já existentes (Agenda / Profissionais), o seguinte bloco:

```markdown
### Agenda por profissional

Agendamentos agora precisam de um profissional (`profissionalId`,
obrigatório em `POST /painel/agendamentos`). O backend calcula uma
janela fixa de 30 minutos por agendamento e rejeita (`409`) duas
situações: conflito de horário com outro agendamento não-cancelado
do mesmo profissional, e horário fora dos blocos de disponibilidade
cadastrados do profissional. `PATCH /painel/agendamentos/:id` revalida
as duas coisas sempre que `dataHora` ou `profissionalId` mudam —
inclusive em agendamentos antigos (sem profissional), que passam a
exigir um profissional para ter a data alterada.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar a Agenda por profissional

1. Com o Postgres, o backend e o painel já rodando e login feito, vá
   em Configurações e cadastre um profissional de teste com um único
   bloco de disponibilidade (ex.: terça-feira, 09:00–12:00).
2. Na Agenda, tente criar um agendamento com esse profissional numa
   terça-feira às 08:00 (fora do bloco) — confirme que aparece o erro
   "Fora do horário de atendimento do profissional" (409).
3. Crie um agendamento válido dentro do bloco (ex.: terça 09:00).
   Tente criar um segundo agendamento com o mesmo profissional às
   09:15 (menos de 30 min de diferença) — confirme o erro "Profissional
   já tem agendamento nesse horário" (409).
4. Crie um terceiro agendamento às 09:45 (30 min de diferença exata do
   primeiro) — confirme que é aceito (sem conflito).
5. Abra o dia na Agenda e confirme que os agendamentos aparecem
   agrupados por profissional.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: documentar checagem de conflito e disponibilidade da agenda por profissional"
```
