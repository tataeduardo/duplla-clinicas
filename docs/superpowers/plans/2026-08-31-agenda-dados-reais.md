# Agenda com Dados Reais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o calendário mensal mockado da tela de Agenda por dados reais do Postgres, e adicionar criação, edição e "exclusão" (cancelamento) manual de agendamentos pela UI.

**Architecture:** Dois novos routers no backend (`leads` para listar leads da clínica, `agendamentos` para listar por mês + criar + atualizar), ambos autenticados via `requireAuth` e filtrados por `clinicaId`. No painel, dois novos módulos de API (`lib/api/leads.ts`, `lib/api/agendamentos.ts`) com uma classe de erro de sessão compartilhada, e o calendário existente (`CalendarioMensal` + componentes filhos) passa a buscar dados reais e ganha dois novos diálogos (formulário de criar/editar, confirmação de exclusão).

**Tech Stack:** Express, Drizzle ORM, PostgreSQL, Next.js App Router (client components), TypeScript, `@base-ui/react` (via shadcn `Select`/`Dialog`/`AlertDialog`).

**Spec:** `docs/superpowers/specs/2026-08-31-agenda-dados-reais-design.md`

## Global Constraints

- Todas as consultas/mutações de `leads`/`agendamentos` são filtradas por `clinica_id` da clínica logada (`req.clinicaId`, populado por `requireAuth`) — sem exceção.
- `agendamentos.status` tem `CHECK` no banco: `IN ('confirmado', 'cancelado', 'concluido')` (sem acento em "concluido"). Criação sempre usa `"confirmado"`; edição pode mudar para qualquer um dos três.
- `agendamentos.observacoes` é o campo de texto livre real — a tela não usa mais `servico` (que não existe no schema).
- "Excluir" um agendamento NÃO remove a linha — chama o mesmo endpoint de atualização (`PATCH`) com `{ status: "cancelado" }`. Não existe rota `DELETE`.
- Login continua único por clínica (sem contas separadas por funcionário) — nenhuma mudança no modelo de autenticação/autorização.
- Criar agendamento com lead novo insere primeiro em `leads` (`nome`, `telefone`, `origem: "manual"`), depois usa o `id` retornado para `agendamentos.leadId`.
- `GET /painel/agendamentos` exige o parâmetro `mes` no formato `YYYY-MM`; formato inválido ou ausente retorna 400.
- Sem testes automatizados neste projeto — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual (Docker) deferida ao usuário.
- Nenhuma mudança de schema/migração — `leads` e `agendamentos` já têm todas as colunas necessárias.

---

### Task 1: Endpoint de leads no backend

**Files:**
- Create: `server/src/routes/leads.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `db` de `server/src/db/client.js`; `leads` de `server/src/db/schema.js`; `requireAuth` de `server/src/middleware/require-auth.js`.
- Produces: `leadsRouter` (Express Router), montado em `/painel/leads`. `GET /painel/leads` retorna `{ id: string, nome: string | null, telefone: string }[]`, consumido pela Task 3 (`fetchLeads()`).

**Conteúdo atual de `server/src/index.ts` (para referência do diff):**

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { authRouter } from "./routes/auth.js";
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
app.use("/webhook", webhookRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3333);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
```

- [ ] **Step 1: Criar `server/src/routes/leads.ts` com o conteúdo completo abaixo**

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

- [ ] **Step 2: Montar `leadsRouter` em `server/src/index.ts`**

Substituir o conteúdo completo do arquivo por:

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { authRouter } from "./routes/auth.js";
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
git add server/src/routes/leads.ts server/src/index.ts
git commit -m "feat: adicionar endpoint GET /painel/leads"
```

---

### Task 2: Endpoints de agendamentos no backend (listar por mês, criar, atualizar)

**Files:**
- Create: `server/src/routes/agendamentos.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `db` de `server/src/db/client.js`; `agendamentos`, `leads` de `server/src/db/schema.js`; `requireAuth`.
- Produces: `agendamentosRouter`, montado em `/painel/agendamentos`:
  - `GET /?mes=YYYY-MM` → `{ id, leadId, leadNome, observacoes, dataHora, status }[]`
  - `POST /` → body `{ leadId, dataHora, observacoes }` ou `{ leadNovo: { nome, telefone }, dataHora, observacoes }` → `{ id: string }` (201)
  - `PATCH /:id` → body parcial `{ dataHora?, observacoes?, status? }` → `{ id: string }`

  Consumido pela Task 3 (`fetchAgendamentos`, `criarAgendamento`, `atualizarAgendamento`).

- [ ] **Step 1: Criar `server/src/routes/agendamentos.ts` com o conteúdo completo abaixo**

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
    const inicioMes = new Date(ano, mesIndice, 1);
    const inicioProximoMes = new Date(ano, mesIndice + 1, 1);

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
          gte(agendamentos.dataHora, inicioMes),
          lt(agendamentos.dataHora, inicioProximoMes),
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

      const [leadCriado] = await db
        .insert(leads)
        .values({
          clinicaId: req.clinicaId,
          nome: nome.trim(),
          telefone: telefone.trim(),
          origem: "manual",
        })
        .returning({ id: leads.id });

      leadIdFinal = leadCriado.id;
    }

    const [agendamentoCriado] = await db
      .insert(agendamentos)
      .values({
        clinicaId: req.clinicaId,
        leadId: leadIdFinal,
        dataHora: new Date(dataHora),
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
      atualizacoes.dataHora = new Date(dataHora);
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

- [ ] **Step 2: Montar `agendamentosRouter` em `server/src/index.ts`**

Adicionar o import e a linha de `app.use`, deixando o arquivo assim:

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { agendamentosRouter } from "./routes/agendamentos.js";
import { authRouter } from "./routes/auth.js";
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
git add server/src/routes/agendamentos.ts server/src/index.ts
git commit -m "feat: adicionar endpoints de agendamentos (listar por mes, criar, atualizar)"
```

---

### Task 3: Módulos de API do painel (leads, agendamentos, erro de sessão compartilhado)

**Files:**
- Create: `painel/src/lib/api/sessao.ts`
- Create: `painel/src/lib/api/leads.ts`
- Create: `painel/src/lib/api/agendamentos.ts`
- Modify: `painel/src/lib/api/dashboard.ts`
- Modify: `painel/src/components/dashboard/dashboard-view.tsx`

**Interfaces:**
- Produces: `SessaoExpiradaError` (classe, de `@/lib/api/sessao`, usada por todos os módulos de API do painel); `Lead`/`fetchLeads()` (de `@/lib/api/leads`); `Agendamento`/`StatusAgendamento`/`CriarAgendamentoPayload`/`AtualizarAgendamentoPayload`/`fetchAgendamentos`/`criarAgendamento`/`atualizarAgendamento` (de `@/lib/api/agendamentos`) — consumidos pela Task 4.

O ciclo anterior (Dashboard com Dados Reais) criou `SessaoExpiradaError` como uma classe local dentro de `lib/api/dashboard.ts`. Como agora três módulos precisam da mesma classe para o mesmo propósito (detectar sessão expirada e redirecionar para `/login`), ela é extraída para um arquivo compartilhado `lib/api/sessao.ts`, e `dashboard.ts` passa a importar de lá em vez de declarar a sua própria cópia.

**Conteúdo atual de `painel/src/lib/api/dashboard.ts` (para referência do diff):**

```ts
export type SummaryMetricIcon = "conversas" | "agendamentos" | "leads" | "conversao";

export interface SummaryMetric {
  icon: SummaryMetricIcon;
  label: string;
  value: number;
  format: "count" | "percent";
  trend: {
    direction: "up" | "down";
    delta: number;
  };
}

export interface FunnelStage {
  stage: string;
  value: number;
}

export interface AgendamentosDia {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetric[];
  funil: FunnelStage[];
  agendamentosSemana: AgendamentosDia[];
}

export class SessaoExpiradaError extends Error {}

export async function fetchDashboardData(): Promise<DashboardData> {
  const resposta = await fetch("/api/painel/dashboard");

  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os dados do dashboard");
  }

  const dados = (await resposta.json()) as DashboardData;

  const iconesEsperados: SummaryMetricIcon[] = ["conversas", "agendamentos", "leads", "conversao"];
  const iconesRecebidos = new Set(dados.metricas?.map((item) => item.icon) ?? []);
  const formatoValido =
    Array.isArray(dados.metricas) &&
    Array.isArray(dados.funil) &&
    Array.isArray(dados.agendamentosSemana) &&
    iconesEsperados.every((icone) => iconesRecebidos.has(icone));

  if (!formatoValido) {
    throw new Error("Resposta do dashboard com formato inesperado");
  }

  return dados;
}

export function getMetric(metricas: SummaryMetric[], icon: SummaryMetricIcon): SummaryMetric {
  const metrica = metricas.find((item) => item.icon === icon);
  if (!metrica) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metrica;
}
```

- [ ] **Step 1: Criar `painel/src/lib/api/sessao.ts` com o conteúdo completo abaixo**

```ts
export class SessaoExpiradaError extends Error {}
```

- [ ] **Step 2: Atualizar `painel/src/lib/api/dashboard.ts` para usar a classe compartilhada**

Remover a linha `export class SessaoExpiradaError extends Error {}` e adicionar, no topo do arquivo, o import:

```ts
import { SessaoExpiradaError } from "./sessao";
```

O restante do arquivo (`fetchDashboardData`, `getMetric`, as interfaces) não muda. O arquivo final fica assim:

```ts
import { SessaoExpiradaError } from "./sessao";

export type SummaryMetricIcon = "conversas" | "agendamentos" | "leads" | "conversao";

export interface SummaryMetric {
  icon: SummaryMetricIcon;
  label: string;
  value: number;
  format: "count" | "percent";
  trend: {
    direction: "up" | "down";
    delta: number;
  };
}

export interface FunnelStage {
  stage: string;
  value: number;
}

export interface AgendamentosDia {
  dia: string;
  quantidade: number;
}

export interface DashboardData {
  metricas: SummaryMetric[];
  funil: FunnelStage[];
  agendamentosSemana: AgendamentosDia[];
}

export async function fetchDashboardData(): Promise<DashboardData> {
  const resposta = await fetch("/api/painel/dashboard");

  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os dados do dashboard");
  }

  const dados = (await resposta.json()) as DashboardData;

  const iconesEsperados: SummaryMetricIcon[] = ["conversas", "agendamentos", "leads", "conversao"];
  const iconesRecebidos = new Set(dados.metricas?.map((item) => item.icon) ?? []);
  const formatoValido =
    Array.isArray(dados.metricas) &&
    Array.isArray(dados.funil) &&
    Array.isArray(dados.agendamentosSemana) &&
    iconesEsperados.every((icone) => iconesRecebidos.has(icone));

  if (!formatoValido) {
    throw new Error("Resposta do dashboard com formato inesperado");
  }

  return dados;
}

export function getMetric(metricas: SummaryMetric[], icon: SummaryMetricIcon): SummaryMetric {
  const metrica = metricas.find((item) => item.icon === icon);
  if (!metrica) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metrica;
}
```

`painel/src/components/dashboard/dashboard-view.tsx` (do ciclo anterior) importa `SessaoExpiradaError` de `@/lib/api/dashboard`. Como essa classe deixa de ser exportada dali, esse import quebra o typecheck — corrija no próximo step.

- [ ] **Step 3: Atualizar o import de `SessaoExpiradaError` em `painel/src/components/dashboard/dashboard-view.tsx`**

O arquivo hoje tem esta linha de import:

```ts
import {
  fetchDashboardData,
  getMetric,
  SessaoExpiradaError,
  type DashboardData,
} from "@/lib/api/dashboard";
```

Trocar por duas linhas de import:

```ts
import { fetchDashboardData, getMetric, type DashboardData } from "@/lib/api/dashboard";
import { SessaoExpiradaError } from "@/lib/api/sessao";
```

Nenhuma outra linha do arquivo muda (o uso de `SessaoExpiradaError` dentro do componente continua igual — só a origem do import muda).

- [ ] **Step 4: Criar `painel/src/lib/api/leads.ts` com o conteúdo completo abaixo**

```ts
import { SessaoExpiradaError } from "./sessao";

export interface Lead {
  id: string;
  nome: string | null;
  telefone: string;
}

export async function fetchLeads(): Promise<Lead[]> {
  const resposta = await fetch("/api/painel/leads");

  if (resposta.status === 401) {
    throw new SessaoExpiradaError();
  }

  if (!resposta.ok) {
    throw new Error("Não foi possível carregar os leads");
  }

  return resposta.json();
}
```

- [ ] **Step 5: Criar `painel/src/lib/api/agendamentos.ts` com o conteúdo completo abaixo**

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

- [ ] **Step 6: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 7: Commit**

```bash
git add painel/src/lib/api/sessao.ts painel/src/lib/api/leads.ts painel/src/lib/api/agendamentos.ts painel/src/lib/api/dashboard.ts painel/src/components/dashboard/dashboard-view.tsx
git commit -m "feat: adicionar modulos de API de leads e agendamentos, extrair SessaoExpiradaError compartilhada"
```

---

### Task 4: Calendário com dados reais e CRUD de agendamentos

**Files:**
- Modify: `painel/src/components/agenda/calendario-utils.ts`
- Modify: `painel/src/components/agenda/calendario-mensal.tsx`
- Modify: `painel/src/components/agenda/dia-celula.tsx`
- Modify: `painel/src/components/agenda/dia-detalhe-dialog.tsx`
- Create: `painel/src/components/agenda/agendamento-form-dialog.tsx`
- Create: `painel/src/components/agenda/excluir-agendamento-alert-dialog.tsx`
- Delete: `painel/src/lib/mock-data/agendamentos.ts`
- Modify: `painel/src/app/(painel)/agenda/page.tsx`

**Interfaces:**
- Consumes: `Agendamento`, `AtualizarAgendamentoPayload`, `CriarAgendamentoPayload`, `StatusAgendamento`, `fetchAgendamentos`, `criarAgendamento`, `atualizarAgendamento` de `@/lib/api/agendamentos`; `Lead`, `fetchLeads` de `@/lib/api/leads`; `SessaoExpiradaError` de `@/lib/api/sessao` (todos da Task 3).
- Produces: `AgendamentoFormDialog`, `ExcluirAgendamentoAlertDialog` (novos componentes, usados só dentro deste arquivo `calendario-mensal.tsx` nesta task).

Todos os arquivos desta task são interdependentes (o calendário só compila e funciona com os dois diálogos novos e os tipos reais), por isso formam uma única task.

**Conteúdo atual de `painel/src/components/agenda/calendario-utils.ts` (para referência do diff):**

```ts
import type { Agendamento } from "@/lib/mock-data/agendamentos";

export function getDiasDaGrade(mesReferencia: Date): Date[] {
  const ano = mesReferencia.getFullYear();
  const mes = mesReferencia.getMonth();
  const primeiroDiaMes = new Date(ano, mes, 1);
  const diaSemanaInicio = primeiroDiaMes.getDay();
  const inicioGrade = new Date(ano, mes, 1 - diaSemanaInicio);

  return Array.from({ length: 42 }, (_, indice) => {
    const dia = new Date(inicioGrade);
    dia.setDate(inicioGrade.getDate() + indice);
    return dia;
  });
}

export function formatarChaveDia(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function agruparPorDia(agendamentos: Agendamento[]): Map<string, Agendamento[]> {
  const grupos = new Map<string, Agendamento[]>();
  for (const agendamento of agendamentos) {
    const chave = formatarChaveDia(new Date(agendamento.dataHora));
    const lista = grupos.get(chave) ?? [];
    lista.push(agendamento);
    grupos.set(chave, lista);
  }
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  }
  return grupos;
}
```

**Conteúdo atual de `painel/src/app/(painel)/agenda/page.tsx` (para referência do diff):**

```tsx
import { CalendarioMensal } from "@/components/agenda/calendario-mensal";

export default function AgendaPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Agenda</h1>
        <p className="text-sm text-muted-foreground">
          Agendamentos sincronizados com o Google Calendar
        </p>
      </div>
      <CalendarioMensal />
    </div>
  );
}
```

- [ ] **Step 1: Atualizar `painel/src/components/agenda/calendario-utils.ts`**

Substituir o conteúdo completo por:

```ts
import type { Agendamento } from "@/lib/api/agendamentos";

export function getDiasDaGrade(mesReferencia: Date): Date[] {
  const ano = mesReferencia.getFullYear();
  const mes = mesReferencia.getMonth();
  const primeiroDiaMes = new Date(ano, mes, 1);
  const diaSemanaInicio = primeiroDiaMes.getDay();
  const inicioGrade = new Date(ano, mes, 1 - diaSemanaInicio);

  return Array.from({ length: 42 }, (_, indice) => {
    const dia = new Date(inicioGrade);
    dia.setDate(inicioGrade.getDate() + indice);
    return dia;
  });
}

export function formatarChaveDia(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function formatarMesParaApi(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  return `${ano}-${mes}`;
}

export function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function agruparPorDia(agendamentos: Agendamento[]): Map<string, Agendamento[]> {
  const grupos = new Map<string, Agendamento[]>();
  for (const agendamento of agendamentos) {
    const chave = formatarChaveDia(new Date(agendamento.dataHora));
    const lista = grupos.get(chave) ?? [];
    lista.push(agendamento);
    grupos.set(chave, lista);
  }
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.dataHora.localeCompare(b.dataHora));
  }
  return grupos;
}
```

- [ ] **Step 2: Atualizar `painel/src/components/agenda/dia-celula.tsx`**

Substituir o conteúdo completo por:

```tsx
"use client";

import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/api/agendamentos";
import { formatarHorario } from "./calendario-utils";

interface DiaCelulaProps {
  data: Date;
  mesReferencia: Date;
  agendamentosDoDia: Agendamento[];
  onAbrirDetalhe: (data: Date) => void;
}

export function DiaCelula({
  data,
  mesReferencia,
  agendamentosDoDia,
  onAbrirDetalhe,
}: DiaCelulaProps) {
  const foraDoMes = data.getMonth() !== mesReferencia.getMonth();
  const hoje = new Date();
  const ehHoje =
    data.getDate() === hoje.getDate() &&
    data.getMonth() === hoje.getMonth() &&
    data.getFullYear() === hoje.getFullYear();

  const visiveis = agendamentosDoDia.slice(0, 2);
  const restantes = agendamentosDoDia.length - visiveis.length;

  return (
    <button
      type="button"
      onClick={() => onAbrirDetalhe(data)}
      className={cn(
        "flex min-h-24 flex-col items-start gap-1 border-b border-r p-2 text-left transition-colors hover:bg-muted",
        foraDoMes && "bg-muted/30 text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
          ehHoje && "bg-brand-magenta text-brand-magenta-foreground",
        )}
      >
        {data.getDate()}
      </span>
      <div className="flex w-full flex-col gap-0.5">
        {visiveis.map((agendamento) => (
          <span
            key={agendamento.id}
            className={cn(
              "truncate rounded px-1.5 py-0.5 text-[10px] font-medium",
              agendamento.status === "cancelado"
                ? "bg-muted text-muted-foreground line-through"
                : "bg-brand-magenta/10 text-brand-magenta",
            )}
          >
            {formatarHorario(agendamento.dataHora)} {agendamento.leadNome ?? "Lead sem nome"}
          </span>
        ))}
        {restantes > 0 && (
          <span className="text-[10px] font-medium text-muted-foreground">
            +{restantes} mais
          </span>
        )}
      </div>
    </button>
  );
}
```

- [ ] **Step 3: Atualizar `painel/src/components/agenda/dia-detalhe-dialog.tsx`**

Substituir o conteúdo completo por:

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

- [ ] **Step 4: Criar `painel/src/components/agenda/agendamento-form-dialog.tsx` com o conteúdo completo abaixo**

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
  onCriar: (payload: CriarAgendamentoPayload) => void;
  onEditar: (id: string, payload: AtualizarAgendamentoPayload) => void;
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

  useEffect(() => {
    if (!aberto) return;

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

  function handleSalvar() {
    const dataHoraIso = new Date(dataHoraTexto).toISOString();

    if (agendamentoEditando) {
      onEditar(agendamentoEditando.id, {
        dataHora: dataHoraIso,
        observacoes: observacoes.trim() || null,
        status,
      });
      return;
    }

    if (modoNovoLead) {
      onCriar({
        leadNovo: { nome: novoLeadNome.trim(), telefone: novoLeadTelefone.trim() },
        dataHora: dataHoraIso,
        observacoes: observacoes.trim(),
      });
    } else {
      onCriar({
        leadId,
        dataHora: dataHoraIso,
        observacoes: observacoes.trim(),
      });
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
          <Button onClick={handleSalvar} disabled={!valido}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 5: Criar `painel/src/components/agenda/excluir-agendamento-alert-dialog.tsx` com o conteúdo completo abaixo**

```tsx
"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Agendamento } from "@/lib/api/agendamentos";

interface ExcluirAgendamentoAlertDialogProps {
  agendamento: Agendamento | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export function ExcluirAgendamentoAlertDialog({
  agendamento,
  onCancelar,
  onConfirmar,
}: ExcluirAgendamentoAlertDialogProps) {
  return (
    <AlertDialog open={agendamento !== null} onOpenChange={(valor) => !valor && onCancelar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Excluir agendamento de &quot;{agendamento?.leadNome ?? "lead sem nome"}&quot;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            O agendamento será marcado como cancelado. Ele deixa de contar como ativo, mas o
            histórico é mantido.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline">Cancelar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirmar}>
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 6: Apagar `painel/src/lib/mock-data/agendamentos.ts`**

```bash
git rm painel/src/lib/mock-data/agendamentos.ts
```

- [ ] **Step 7: Substituir `painel/src/components/agenda/calendario-mensal.tsx` pelo conteúdo completo abaixo**

```tsx
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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

  const carregarMes = useCallback(
    (mes: Date) => {
      setAgendamentos(null);
      setErro(false);
      fetchAgendamentos(formatarMesParaApi(mes))
        .then(setAgendamentos)
        .catch((err) => {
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

- [ ] **Step 8: Atualizar o subtítulo em `painel/src/app/(painel)/agenda/page.tsx`**

Substituir o conteúdo completo por:

```tsx
import { CalendarioMensal } from "@/components/agenda/calendario-mensal";

export default function AgendaPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Agenda</h1>
        <p className="text-sm text-muted-foreground">
          Visualize e gerencie os agendamentos da sua clínica
        </p>
      </div>
      <CalendarioMensal />
    </div>
  );
}
```

- [ ] **Step 9: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 10: Commit**

```bash
git add painel/src/components/agenda painel/src/app/\(painel\)/agenda/page.tsx
git commit -m "feat: calendario da agenda com dados reais e CRUD de agendamentos"
```

Nota: `painel/src/lib/mock-data/agendamentos.ts` já foi removido via `git rm` no Step 6; o commit acima registra essa remoção junto.

---

### Task 5: Verificação final e documentação

**Files:**
- Modify: `server/README.md` (mesmo local onde a Task 5 do plano anterior documentou o seed e a checklist do Dashboard).

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, uma nota sobre os novos endpoints**

Adicionar um parágrafo (próximo à documentação já existente do seed/dashboard) com o seguinte texto:

```markdown
### Agenda com dados reais

Além do dashboard, a tela de Agenda do painel agora usa dados reais:
`GET /painel/leads` lista os leads da clínica, e `GET/POST/PATCH
/painel/agendamentos` listam por mês, criam e atualizam agendamentos
(incluindo "excluir", que marca `status = "cancelado"` em vez de
remover a linha).
```

- [ ] **Step 2: Adicionar a checklist de verificação manual da Agenda**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar a Agenda com dados reais

1. Com o Postgres, o backend e o painel já rodando (mesmos passos da
   checklist do Dashboard) e login feito, abra a tela Agenda.
2. Confirme que os agendamentos inseridos pelo seed aparecem no
   calendário do mês correspondente.
3. Clique em um dia, depois em "Novo agendamento": crie um agendamento
   escolhendo um lead existente, e outro cadastrando um lead novo.
   Confirme que ambos aparecem no calendário depois de salvar.
4. Edite um agendamento (mude data/hora, observações e status para
   "Concluído") e confirme que a mudança aparece no calendário.
5. Exclua um agendamento e confirme, direto no banco
   (`SELECT status FROM agendamentos WHERE id = '...'`), que a linha
   continua existindo com `status = 'cancelado'` — não foi removida.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: documentar endpoints e verificacao manual da agenda com dados reais"
```
