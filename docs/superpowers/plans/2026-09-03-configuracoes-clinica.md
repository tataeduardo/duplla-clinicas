# Configurações da Clínica Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar a tela de Configurações (hoje 100% mockada) a dados reais da clínica, e tornar reais duas regras de negócio que hoje só existem visualmente: duração padrão da consulta (substituindo a constante fixa de 30 min da Agenda por Profissional) e antecedência mínima para agendar.

**Architecture:** Um novo router `clinica.ts` expõe `GET`/`PATCH /painel/clinica` para ler e gravar os campos editáveis de uma única linha (a clínica autenticada). `agendamentos.ts` passa a buscar `duracaoPadraoMinutos`/`antecedenciaMinimaHoras` da clínica antes de checar conflito/disponibilidade, em vez de usar uma constante fixa. O painel ganha um módulo de API (`lib/api/configuracoes.ts`) e `ConfiguracoesView` é reescrito para buscar/gravar dados reais, substituindo o mock.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS), Next.js App Router (client components), TypeScript.

**Spec:** `docs/superpowers/specs/2026-09-03-configuracoes-clinica-design.md`

## Global Constraints

- `duracaoPadraoMinutos` (novo, `smallint NOT NULL DEFAULT 30`) e `antecedenciaMinimaHoras` (novo, `smallint NOT NULL DEFAULT 0`) — os defaults preservam o comportamento atual até a clínica mudar o valor.
- `servicosPrestados` é uma lista simples de strings (`text[]`), sem preço/duração por serviço.
- `promptCustomizado` continua um único campo de texto livre (não se divide em "prompt" + "comportamento").
- `telefoneWhatsapp` nunca é editável via `PATCH /painel/clinica` — é somente leitura.
- Toda query/mutação roda dentro de `withClinicaContext`. Resposta HTTP das rotas de escrita só é enviada DEPOIS que a transação resolve.
- Mudar `duracaoPadraoMinutos`/`antecedenciaMinimaHoras` NUNCA revalida agendamentos já existentes — só passa a valer para novos agendamentos/edições de data a partir da mudança.
- Antecedência mínima: quando `antecedenciaMinimaHoras = 0` (padrão), a checagem é pulada inteiramente. Quando `> 0`, `POST` sempre checa; `PATCH` só checa quando `dataHora` está presente no body (mesma filosofia condicional já usada para conflito/disponibilidade).
- Sem testes automatizados — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual real contra o Postgres (já rodando nesta máquina).

---

### Task 1: Schema e migration

**Files:**
- Modify: `server/src/db/schema.ts`
- Create: `db/migrations/0006_clinica_configuracoes.sql`

**Interfaces:**
- Produces: `clinicas.duracaoPadraoMinutos`, `clinicas.antecedenciaMinimaHoras`, `clinicas.servicosPrestados` (colunas Drizzle novas), consumidas pelas Tasks 2 e 3.

**Conteúdo atual da tabela `clinicas` em `server/src/db/schema.ts` (para referência do diff — só essa tabela muda, o resto do arquivo fica igual):**

```ts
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
```

- [ ] **Step 1: Atualizar a tabela `clinicas` em `server/src/db/schema.ts`**

Substituir o bloco acima por (adiciona três campos novos, entre `horarioFuncionamento` e `ativo`):

```ts
export const clinicas = pgTable("clinicas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  tipo: text("tipo"),
  telefoneWhatsapp: text("telefone_whatsapp").unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  promptCustomizado: text("prompt_customizado"),
  horarioFuncionamento: jsonb("horario_funcionamento"),
  duracaoPadraoMinutos: smallint("duracao_padrao_minutos").notNull().default(30),
  antecedenciaMinimaHoras: smallint("antecedencia_minima_horas").notNull().default(0),
  servicosPrestados: text("servicos_prestados").array(),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

`smallint` já está importado no topo do arquivo (usado em `profissionalDisponibilidade.diaSemana`) — não precisa adicionar import novo. Nenhuma outra tabela do arquivo muda.

- [ ] **Step 2: Criar `db/migrations/0006_clinica_configuracoes.sql` com o conteúdo completo abaixo**

```sql
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS duracao_padrao_minutos SMALLINT NOT NULL DEFAULT 30;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS antecedencia_minima_horas SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS servicos_prestados TEXT[];
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Aplicar a migration contra o banco local**

Run: `cd server && pnpm migrate` (ou `npx tsx src/db/migrate.ts` se o wrapper `pnpm` não mostrar saída)
Expected: saída mostra `apply 0006_clinica_configuracoes.sql` (as migrations anteriores aparecem como `skip ... (already applied)`). Se o Postgres local não estiver rodando, suba com `docker compose up -d` antes.

- [ ] **Step 5: Commit**

```bash
git add server/src/db/schema.ts db/migrations/0006_clinica_configuracoes.sql
git commit -m "feat: adicionar duracao padrao, antecedencia minima e servicos prestados em clinicas"
```

---

### Task 2: Rota de configurações da clínica

**Files:**
- Create: `server/src/routes/clinica.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `clinicas` de `../db/schema.js`; `withClinicaContext` de `../db/tenant-context.js`; `requireAuth` de `../middleware/require-auth.js`.
- Produces: `clinicaRouter` (exportado, montado em `/painel/clinica`). `GET /` retorna `{ nome, tipo, telefoneWhatsapp, promptCustomizado, horarioFuncionamento, duracaoPadraoMinutos, antecedenciaMinimaHoras, servicosPrestados }`. `PATCH /` aceita atualização parcial dos mesmos campos exceto `telefoneWhatsapp`, retorna `{ id }`. Consumida pela Task 4.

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

- [ ] **Step 1: Criar `server/src/routes/clinica.ts` com o conteúdo completo abaixo**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { clinicas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const clinicaRouter = Router();

const TIPOS_VALIDOS = ["odontologica", "estetica", "outro"] as const;
type TipoClinica = (typeof TIPOS_VALIDOS)[number];

const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

interface BlocoHorario {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

function isTipoValido(valor: unknown): valor is TipoClinica {
  return typeof valor === "string" && (TIPOS_VALIDOS as readonly string[]).includes(valor);
}

function validarHorarioFuncionamento(valor: unknown): BlocoHorario[] | null {
  if (!Array.isArray(valor)) return null;

  const blocos: BlocoHorario[] = [];

  for (const item of valor) {
    if (typeof item !== "object" || item === null) return null;
    const { dia, ativo, abertura, fechamento } = item as Record<string, unknown>;

    if (typeof dia !== "string" || !dia.trim()) return null;
    if (typeof ativo !== "boolean") return null;
    if (typeof abertura !== "string" || !REGEX_HORA.test(abertura)) return null;
    if (typeof fechamento !== "string" || !REGEX_HORA.test(fechamento)) return null;

    blocos.push({ dia, ativo, abertura, fechamento });
  }

  return blocos;
}

function validarServicosPrestados(valor: unknown): string[] | null {
  if (!Array.isArray(valor)) return null;

  const servicos: string[] = [];
  for (const item of valor) {
    if (typeof item !== "string" || !item.trim()) return null;
    servicos.push(item.trim());
  }

  return servicos;
}

clinicaRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const clinica = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .select({
          nome: clinicas.nome,
          tipo: clinicas.tipo,
          telefoneWhatsapp: clinicas.telefoneWhatsapp,
          promptCustomizado: clinicas.promptCustomizado,
          horarioFuncionamento: clinicas.horarioFuncionamento,
          duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
          antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
          servicosPrestados: clinicas.servicosPrestados,
        })
        .from(clinicas)
        .where(eq(clinicas.id, clinicaId));

      return linha ?? null;
    });

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json(clinica);
  } catch (err) {
    next(err);
  }
});

clinicaRouter.patch("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const {
      nome,
      tipo,
      promptCustomizado,
      horarioFuncionamento,
      duracaoPadraoMinutos,
      antecedenciaMinimaHoras,
      servicosPrestados,
    } = req.body ?? {};

    const atualizacoes: Partial<{
      nome: string;
      tipo: TipoClinica;
      promptCustomizado: string | null;
      horarioFuncionamento: BlocoHorario[];
      duracaoPadraoMinutos: number;
      antecedenciaMinimaHoras: number;
      servicosPrestados: string[];
    }> = {};

    if (nome !== undefined) {
      if (typeof nome !== "string" || !nome.trim()) {
        res.status(400).json({ error: "Campo 'nome' inválido" });
        return;
      }
      atualizacoes.nome = nome.trim();
    }

    if (tipo !== undefined) {
      if (!isTipoValido(tipo)) {
        res.status(400).json({ error: "Campo 'tipo' inválido" });
        return;
      }
      atualizacoes.tipo = tipo;
    }

    if (promptCustomizado !== undefined) {
      if (promptCustomizado !== null && typeof promptCustomizado !== "string") {
        res.status(400).json({ error: "Campo 'promptCustomizado' inválido" });
        return;
      }
      atualizacoes.promptCustomizado = promptCustomizado;
    }

    if (horarioFuncionamento !== undefined) {
      const blocos = validarHorarioFuncionamento(horarioFuncionamento);
      if (blocos === null) {
        res.status(400).json({ error: "Campo 'horarioFuncionamento' inválido" });
        return;
      }
      atualizacoes.horarioFuncionamento = blocos;
    }

    if (duracaoPadraoMinutos !== undefined) {
      if (
        typeof duracaoPadraoMinutos !== "number" ||
        !Number.isInteger(duracaoPadraoMinutos) ||
        duracaoPadraoMinutos <= 0
      ) {
        res.status(400).json({ error: "Campo 'duracaoPadraoMinutos' inválido" });
        return;
      }
      atualizacoes.duracaoPadraoMinutos = duracaoPadraoMinutos;
    }

    if (antecedenciaMinimaHoras !== undefined) {
      if (
        typeof antecedenciaMinimaHoras !== "number" ||
        !Number.isInteger(antecedenciaMinimaHoras) ||
        antecedenciaMinimaHoras < 0
      ) {
        res.status(400).json({ error: "Campo 'antecedenciaMinimaHoras' inválido" });
        return;
      }
      atualizacoes.antecedenciaMinimaHoras = antecedenciaMinimaHoras;
    }

    if (servicosPrestados !== undefined) {
      const servicos = validarServicosPrestados(servicosPrestados);
      if (servicos === null) {
        res.status(400).json({ error: "Campo 'servicosPrestados' inválido" });
        return;
      }
      atualizacoes.servicosPrestados = servicos;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const atualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .update(clinicas)
        .set(atualizacoes)
        .where(eq(clinicas.id, clinicaId))
        .returning({ id: clinicas.id });

      return linha ?? null;
    });

    if (!atualizado) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json({ id: atualizado.id });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Montar a rota em `server/src/index.ts`**

Adicionar o import, junto aos demais imports de routers (ordem alfabética, entre `baseConhecimentoRouter` e `leadsRouter`):

```ts
import { clinicaRouter } from "./routes/clinica.js";
```

E montar a rota, junto às demais montagens em `/painel/*` (posição sugerida: logo depois de `/painel/base-conhecimento`):

```ts
app.use("/painel/clinica", clinicaRouter);
```

O arquivo final deve ficar assim (para conferência — mesma estrutura, só com a linha de import e a linha de `app.use` novas):

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { agendamentosRouter } from "./routes/agendamentos.js";
import { authRouter } from "./routes/auth.js";
import { baseConhecimentoRouter } from "./routes/base-conhecimento.js";
import { clinicaRouter } from "./routes/clinica.js";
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
app.use("/painel/clinica", clinicaRouter);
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

- [ ] **Step 4: Verificação manual real contra o Postgres local**

Com o backend rodando (`cd server && npx tsx watch src/index.ts`, porta 3333) e um login válido (use a clínica de dev do `seed.ts`, `dona@clinicasorriso.com.br`), confirme:
- `GET /painel/clinica` (autenticado) retorna os campos esperados, com `duracaoPadraoMinutos: 30` e `antecedenciaMinimaHoras: 0` (defaults da migration).
- `PATCH /painel/clinica` com `{ "duracaoPadraoMinutos": 45 }` retorna `200` e um `GET` subsequente confirma o valor `45` persistido.
- `PATCH /painel/clinica` com `{ "tipo": "invalido" }` retorna `400`.

- [ ] **Step 5: Commit**

```bash
git add server/src/routes/clinica.ts server/src/index.ts
git commit -m "feat: adicionar rota de configuracoes da clinica (GET/PATCH /painel/clinica)"
```

---

### Task 3: Duração e antecedência mínima configuráveis na Agenda por Profissional

**Files:**
- Modify: `server/src/routes/agendamentos.ts`

**Interfaces:**
- Consumes: `clinicas` de `../db/schema.js` (novo import); `clinicas.duracaoPadraoMinutos`/`clinicas.antecedenciaMinimaHoras` (Task 1).
- Produces: `POST /` e `PATCH /:id` passam a rejeitar (`400`) uma `dataHora` mais próxima de agora do que `antecedenciaMinimaHoras` permite; `verificarConflito`/`verificarDisponibilidade` passam a receber `duracaoMinutos` como parâmetro em vez de uma constante fixa.

**Conteúdo atual de `server/src/routes/agendamentos.ts` (para referência do diff — arquivo inteiro, pois as mudanças tocam várias partes):**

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

- [ ] **Step 1: Substituir `server/src/routes/agendamentos.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { and, asc, eq, gt, gte, lt, ne } from "drizzle-orm";
import { agendamentos, clinicas, leads, profissionais, profissionalDisponibilidade } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

async function buscarConfiguracoesAgenda(
  tx: Tx,
  clinicaId: string,
): Promise<{ duracaoPadraoMinutos: number; antecedenciaMinimaHoras: number } | null> {
  const [clinica] = await tx
    .select({
      duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
      antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
    })
    .from(clinicas)
    .where(eq(clinicas.id, clinicaId));

  return clinica ?? null;
}

function validarAntecedenciaMinima(
  dataHora: Date,
  antecedenciaMinimaHoras: number,
): { valido: true } | { valido: false; mensagem: string } {
  if (antecedenciaMinimaHoras <= 0) return { valido: true };

  const limiteMinimo = new Date(Date.now() + antecedenciaMinimaHoras * 60 * 60 * 1000);
  if (dataHora < limiteMinimo) {
    return {
      valido: false,
      mensagem: `Agendamento precisa ser feito com pelo menos ${antecedenciaMinimaHoras} hora(s) de antecedência`,
    };
  }

  return { valido: true };
}

async function verificarConflito(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  duracaoMinutos: number,
  agendamentoIdExcluido?: string,
): Promise<boolean> {
  const janelaInicio = new Date(inicio.getTime() - duracaoMinutos * 60 * 1000);
  const janelaFim = new Date(inicio.getTime() + duracaoMinutos * 60 * 1000);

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
  duracaoMinutos: number,
): Promise<boolean> {
  const diaSemana = inicio.getDay();
  const pad = (valor: number) => String(valor).padStart(2, "0");
  const horaInicioStr = `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`;
  const fim = new Date(inicio.getTime() + duracaoMinutos * 60 * 1000);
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
      const configuracoes = await buscarConfiguracoesAgenda(tx, clinicaId);
      if (!configuracoes) {
        return { tipo: "erro", status: 404, corpo: { error: "Clínica não encontrada" } };
      }

      const antecedencia = validarAntecedenciaMinima(
        dataHoraParsed,
        configuracoes.antecedenciaMinimaHoras,
      );
      if (!antecedencia.valido) {
        return { tipo: "erro", status: 400, corpo: { error: antecedencia.mensagem } };
      }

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

      const temConflito = await verificarConflito(
        tx,
        clinicaId,
        profissionalId,
        dataHoraParsed,
        configuracoes.duracaoPadraoMinutos,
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
        profissionalId,
        dataHoraParsed,
        configuracoes.duracaoPadraoMinutos,
      );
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

        const configuracoes = await buscarConfiguracoesAgenda(tx, clinicaId);
        if (!configuracoes) {
          return { tipo: "erro", status: 404, corpo: { error: "Clínica não encontrada" } };
        }

        if (dataHoraParsed !== undefined) {
          const antecedencia = validarAntecedenciaMinima(
            dataHoraParsed,
            configuracoes.antecedenciaMinimaHoras,
          );
          if (!antecedencia.valido) {
            return { tipo: "erro", status: 400, corpo: { error: antecedencia.mensagem } };
          }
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
          configuracoes.duracaoPadraoMinutos,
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
          configuracoes.duracaoPadraoMinutos,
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

Note: a checagem de antecedência mínima no `PATCH` só roda quando `dataHoraParsed !== undefined` (ou seja, quando o body inclui `dataHora`) — editar só `profissionalId` num agendamento futuro não reavalia a antecedência, mesmo que `precisaRevalidar` seja `true` por causa do `profissionalId`. Isso é intencional: a antecedência mínima é sobre a distância entre "agora" e a data marcada, não sobre qual profissional atende.

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Verificação manual real contra o Postgres local**

Com o backend rodando e `duracaoPadraoMinutos` da clínica de teste ajustado para `45` (via `PATCH /painel/clinica` da Task 2), confirme:
- Dois agendamentos para o mesmo profissional com 30 min de diferença agora retornam `409` (antes seriam aceitos, já que 30 min era exatamente o limite).
- Dois agendamentos com 45 min de diferença exata são aceitos.
- Com `antecedenciaMinimaHoras` ajustado para `2`, tentar criar um agendamento para daqui a 30 minutos retorna `400` com a mensagem específica.
- Com `antecedenciaMinimaHoras = 0` (padrão), criar um agendamento para daqui a 5 minutos continua funcionando.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/agendamentos.ts
git commit -m "feat: tornar duracao padrao e antecedencia minima configuraveis por clinica"
```

---

### Task 4: Módulo de API de configurações no painel

**Files:**
- Create: `painel/src/lib/api/configuracoes.ts`
- Delete: `painel/src/lib/mock-data/configuracoes.ts`

**Interfaces:**
- Produces: `ConfiguracoesClinica`, `HorarioDia`, `TipoClinica`, `AtualizarConfiguracoesPayload`, `fetchConfiguracoes()`, `salvarConfiguracoes(payload)`. Consumidos pela Task 5.

- [ ] **Step 1: Criar `painel/src/lib/api/configuracoes.ts` com o conteúdo completo abaixo**

```ts
import { SessaoExpiradaError } from "./sessao";

export interface HorarioDia {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

export type TipoClinica = "odontologica" | "estetica" | "outro";

export interface ConfiguracoesClinica {
  nome: string;
  tipo: TipoClinica | null;
  telefoneWhatsapp: string | null;
  promptCustomizado: string | null;
  horarioFuncionamento: HorarioDia[] | null;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
  servicosPrestados: string[] | null;
}

export interface AtualizarConfiguracoesPayload {
  nome?: string;
  tipo?: TipoClinica;
  promptCustomizado?: string | null;
  horarioFuncionamento?: HorarioDia[];
  duracaoPadraoMinutos?: number;
  antecedenciaMinimaHoras?: number;
  servicosPrestados?: string[];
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

export async function fetchConfiguracoes(): Promise<ConfiguracoesClinica> {
  const resposta = await fetch("/api/painel/clinica");
  return tratarResposta<ConfiguracoesClinica>(resposta, "Não foi possível carregar as configurações");
}

export async function salvarConfiguracoes(
  payload: AtualizarConfiguracoesPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/clinica", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível salvar as configurações");
}
```

- [ ] **Step 2: Apagar `painel/src/lib/mock-data/configuracoes.ts`**

Esse arquivo deixa de ser usado assim que a Task 5 reescrever `configuracoes-view.tsx` e `horario-dia-row.tsx` para importar de `@/lib/api/configuracoes` em vez de `@/lib/mock-data/configuracoes`. Apague o arquivo nesta task; se o typecheck da Task 5 reclamar de um import não resolvido, é sinal de que algum arquivo ainda não foi migrado — resolva antes de prosseguir.

```bash
git rm painel/src/lib/mock-data/configuracoes.ts
```

- [ ] **Step 3: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: erros de tipo APENAS em `painel/src/components/configuracoes/configuracoes-view.tsx` e `painel/src/components/configuracoes/horario-dia-row.tsx` (ainda importam de `@/lib/mock-data/configuracoes`, que não existe mais — corrigido na Task 5). Se aparecer QUALQUER outro erro fora desses dois arquivos, investigue antes de prosseguir.

- [ ] **Step 4: Commit**

```bash
git add painel/src/lib/api/configuracoes.ts
git commit -m "feat: adicionar modulo de API de configuracoes da clinica e remover mock"
```

---

### Task 5: Tela de Configurações com dados reais

**Files:**
- Modify: `painel/src/components/configuracoes/configuracoes-view.tsx`
- Modify: `painel/src/components/configuracoes/horario-dia-row.tsx`

**Interfaces:**
- Consumes: `fetchConfiguracoes`, `salvarConfiguracoes`, `ConfiguracoesClinica`, `HorarioDia`, `TipoClinica`, `AtualizarConfiguracoesPayload` de `@/lib/api/configuracoes` (Task 4); `SessaoExpiradaError` de `@/lib/api/sessao`; `ProfissionaisCard` (sem mudanças).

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
import { ProfissionaisCard } from "./profissionais-card";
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

      <ProfissionaisCard />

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

**Conteúdo atual de `painel/src/components/configuracoes/horario-dia-row.tsx` (para referência do diff):**

```tsx
"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { HorarioDia } from "@/lib/mock-data/configuracoes";

interface HorarioDiaRowProps {
  horario: HorarioDia;
  onAlterar: (horario: HorarioDia) => void;
}

export function HorarioDiaRow({ horario, onAlterar }: HorarioDiaRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b py-3 last:border-b-0">
      <div className="flex w-32 items-center gap-2">
        <Switch
          checked={horario.ativo}
          onCheckedChange={(ativo) => onAlterar({ ...horario, ativo })}
          aria-label={horario.dia}
        />
        <span className="text-sm font-medium">{horario.dia}</span>
      </div>
      {horario.ativo ? (
        <div className="flex items-center gap-2">
          <Input
            type="time"
            value={horario.abertura}
            onChange={(event) => onAlterar({ ...horario, abertura: event.target.value })}
            className="w-28"
            aria-label={`Horário de abertura — ${horario.dia}`}
          />
          <span className="text-sm text-muted-foreground">até</span>
          <Input
            type="time"
            value={horario.fechamento}
            onChange={(event) => onAlterar({ ...horario, fechamento: event.target.value })}
            className="w-28"
            aria-label={`Horário de fechamento — ${horario.dia}`}
          />
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">Fechado</span>
      )}
    </div>
  );
}
```

- [ ] **Step 1: Substituir `painel/src/components/configuracoes/configuracoes-view.tsx` pelo conteúdo completo abaixo**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
import { ProfissionaisCard } from "./profissionais-card";
import {
  fetchConfiguracoes,
  salvarConfiguracoes,
  type HorarioDia,
  type TipoClinica,
} from "@/lib/api/configuracoes";
import { SessaoExpiradaError } from "@/lib/api/sessao";

const TIPOS: { value: TipoClinica; label: string }[] = [
  { value: "odontologica", label: "Odontológica" },
  { value: "estetica", label: "Estética" },
  { value: "outro", label: "Outro" },
];

const HORARIO_PADRAO: HorarioDia[] = [
  { dia: "Segunda", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Terça", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Quarta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Quinta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Sexta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Sábado", ativo: true, abertura: "09:00", fechamento: "13:00" },
  { dia: "Domingo", ativo: false, abertura: "09:00", fechamento: "13:00" },
];

export function ConfiguracoesView() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoClinica>("odontologica");
  const [telefoneWhatsapp, setTelefoneWhatsapp] = useState("");
  const [promptCustomizado, setPromptCustomizado] = useState("");
  const [horarioFuncionamento, setHorarioFuncionamento] = useState<HorarioDia[]>(HORARIO_PADRAO);
  const [duracaoPadraoMinutos, setDuracaoPadraoMinutos] = useState(30);
  const [antecedenciaMinimaHoras, setAntecedenciaMinimaHoras] = useState(0);
  const [servicosPrestadosTexto, setServicosPrestadosTexto] = useState("");

  const carregarConfiguracoes = useCallback(() => {
    setCarregando(true);
    setErro(false);
    fetchConfiguracoes()
      .then((dados) => {
        setNome(dados.nome);
        setTipo(dados.tipo ?? "odontologica");
        setTelefoneWhatsapp(dados.telefoneWhatsapp ?? "");
        setPromptCustomizado(dados.promptCustomizado ?? "");
        setHorarioFuncionamento(
          dados.horarioFuncionamento && dados.horarioFuncionamento.length > 0
            ? dados.horarioFuncionamento
            : HORARIO_PADRAO,
        );
        setDuracaoPadraoMinutos(dados.duracaoPadraoMinutos);
        setAntecedenciaMinimaHoras(dados.antecedenciaMinimaHoras);
        setServicosPrestadosTexto((dados.servicosPrestados ?? []).join(", "));
        setCarregando(false);
      })
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
        setCarregando(false);
      });
  }, [router]);

  useEffect(() => {
    carregarConfiguracoes();
  }, [carregarConfiguracoes]);

  function handleAlterarHorario(horarioAtualizado: HorarioDia) {
    setHorarioFuncionamento((atual) =>
      atual.map((horario) => (horario.dia === horarioAtualizado.dia ? horarioAtualizado : horario)),
    );
  }

  async function handleSalvar() {
    const servicosPrestados = Array.from(
      new Set(
        servicosPrestadosTexto
          .split(",")
          .map((servico) => servico.trim())
          .filter((servico) => servico.length > 0),
      ),
    );

    setSalvando(true);
    try {
      await salvarConfiguracoes({
        nome: nome.trim(),
        tipo,
        promptCustomizado: promptCustomizado.trim() || null,
        horarioFuncionamento,
        duracaoPadraoMinutos,
        antecedenciaMinimaHoras,
        servicosPrestados,
      });
      toast.success("Configurações salvas");
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar as configurações");
    } finally {
      setSalvando(false);
    }
  }

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar as configurações.
      </div>
    );
  }

  if (carregando) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando configurações...
      </div>
    );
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
              <Input id="nome" value={nome} onChange={(event) => setNome(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo</Label>
              <Select
                items={TIPOS}
                value={tipo}
                onValueChange={(valor) => valor && setTipo(valor as TipoClinica)}
              >
                <SelectTrigger id="tipo" className="w-full">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">Número de WhatsApp conectado</Label>
            <div className="flex items-center gap-2">
              <Input id="whatsapp" value={telefoneWhatsapp} readOnly />
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                Conectado
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Prompt do agente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="prompt">Prompt customizado</Label>
          <Textarea
            id="prompt"
            value={promptCustomizado}
            onChange={(event) => setPromptCustomizado(event.target.value)}
            rows={4}
            placeholder="Ex.: Seja acolhedor e profissional. Use uma linguagem simples, sem jargões técnicos."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Serviços prestados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="servicos">Serviços (separados por vírgula)</Label>
          <Input
            id="servicos"
            value={servicosPrestadosTexto}
            onChange={(event) => setServicosPrestadosTexto(event.target.value)}
            placeholder="Ex.: Limpeza, Clareamento, Implante"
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
              min={1}
              value={duracaoPadraoMinutos}
              onChange={(event) => setDuracaoPadraoMinutos(Number(event.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="antecedencia">Antecedência mínima para agendar (horas)</Label>
            <Input
              id="antecedencia"
              type="number"
              min={0}
              value={antecedenciaMinimaHoras}
              onChange={(event) => setAntecedenciaMinimaHoras(Number(event.target.value))}
            />
          </div>
        </CardContent>
      </Card>

      <ProfissionaisCard />

      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
        </CardHeader>
        <CardContent>
          {horarioFuncionamento.map((horario) => (
            <HorarioDiaRow key={horario.dia} horario={horario} onAlterar={handleAlterarHorario} />
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSalvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar alterações"}
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Atualizar o import de `painel/src/components/configuracoes/horario-dia-row.tsx`**

Trocar:

```ts
import type { HorarioDia } from "@/lib/mock-data/configuracoes";
```

por:

```ts
import type { HorarioDia } from "@/lib/api/configuracoes";
```

Nenhuma outra linha do arquivo muda — o tipo `HorarioDia` tem o mesmo formato nos dois lugares (`{ dia, ativo, abertura, fechamento }`).

- [ ] **Step 3: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 4: Verificação manual real contra o Postgres local**

Com backend e painel rodando e login feito:
- Abrir Configurações, confirmar que os campos carregam com os valores reais da clínica de dev (não o mock antigo).
- Editar nome, tipo, prompt, serviços prestados, duração padrão, antecedência mínima e um dia do horário de funcionamento; clicar "Salvar alterações"; recarregar a página (F5) e confirmar que tudo persistiu.
- Deixar o campo "Nome da clínica" vazio e salvar — confirmar que aparece a mensagem de erro específica do backend ("Campo 'nome' inválido"), não uma genérica.

- [ ] **Step 5: Commit**

```bash
git add painel/src/components/configuracoes/configuracoes-view.tsx painel/src/components/configuracoes/horario-dia-row.tsx
git commit -m "feat: conectar tela de configuracoes da clinica a dados reais"
```

---

### Task 6: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre configurações da clínica**

Adicionar, próximo às seções já existentes, o seguinte bloco:

```markdown
### Configurações da clínica

`GET`/`PATCH /painel/clinica` leem e gravam os dados editáveis da
clínica autenticada: nome, tipo, prompt customizado, horário de
funcionamento, serviços prestados, duração padrão da consulta e
antecedência mínima para agendar. `duracaoPadraoMinutos` (default 30)
e `antecedenciaMinimaHoras` (default 0) alimentam diretamente as
checagens de conflito/disponibilidade/antecedência da Agenda por
Profissional — mudar esses valores não revalida agendamentos já
existentes, só passa a valer a partir da mudança.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar Configurações da clínica

1. Com Postgres, backend e painel rodando e login feito, abra
   Configurações e confirme que os campos carregam com dados reais
   (não mais o mock).
2. Mude a duração padrão da consulta para 45 minutos e salve. Na
   Agenda, confirme que dois agendamentos com 30 min de diferença para
   o mesmo profissional agora dão conflito (`409`), e que 45 min de
   diferença exata é aceito.
3. Mude a antecedência mínima para 2 horas e salve. Tente criar um
   agendamento para daqui a 30 minutos — confirme o erro específico de
   antecedência (`400`).
4. Volte a antecedência mínima para 0 e confirme que agendar para
   daqui a 5 minutos volta a funcionar normalmente.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/README.md
git commit -m "docs: documentar configuracoes da clinica e regras de agenda configuraveis"
```
