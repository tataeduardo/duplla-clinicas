# Dashboard com Dados Reais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir os dados 100% mockados do Dashboard do Painel por consultas reais ao Postgres (métricas com tendência, funil de vendas, gráfico semanal de agendamentos), mantendo apenas a mini-lista de conversas em destaque mockada.

**Architecture:** Novo serviço `server/src/services/dashboard.ts` com toda a lógica de consulta (Drizzle) e cálculo de tendência, exposto via `GET /painel/dashboard` (autenticado). O seed é estendido para inserir leads/conversas/agendamentos de exemplo para a clínica de desenvolvimento. No Painel, um novo módulo `lib/api/dashboard.ts` busca os dados reais; um novo `DashboardView` (client component) orquestra o fetch e a renderização; `page.tsx` vira um wrapper fino.

**Tech Stack:** Express, Drizzle ORM (`drizzle-orm/node-postgres`), PostgreSQL, Next.js App Router (client component + `useEffect`), TypeScript.

**Spec:** `docs/superpowers/specs/2026-08-31-dashboard-dados-reais-design.md`

## Global Constraints

- Todas as consultas do dashboard são filtradas por `clinica_id` da clínica logada (`req.clinicaId`, populado por `requireAuth`).
- `leads.status` é texto livre (sem CHECK constraint no banco); os valores usados como convenção de código são `'novo'` (default), `'qualificado'`, `'convertido'`.
- `agendamentos.status` TEM CHECK constraint no banco: `IN ('confirmado', 'cancelado', 'concluido')` (sem acento em "concluido"). Nunca usar outro valor.
- `conversas.papel` TEM CHECK constraint no banco: `IN ('user', 'assistant')`. Nunca usar `'lead'`/`'agente'`/`'clinica'` (esses são valores do mock do frontend, de um schema diferente — não usar aqui).
- Cálculo de tendência (contagens e taxa de conversão): se o valor do período anterior for `0`, tendência é `"up"`/`100` se o valor atual for `> 0`, senão `"down"`/`0`. Caso contrário, `delta = round(((atual - anterior) / anterior) * 100)`, direção `"up"` se `delta >= 0` (delta relatado como valor absoluto).
- Sem testes automatizados neste projeto (nem backend nem frontend) — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual (depende de Docker) deferida ao usuário.
- O seed só deve inserir dados de negócio (leads/conversas/agendamentos) se a clínica de desenvolvimento ainda não tiver nenhum lead — idempotência.
- `NODE_ENV === "production"` continua bloqueando a execução do seed inteiro (guarda já existente, não remover).

---

### Task 1: Estender o seed com dados de exemplo

**Files:**
- Modify: `server/src/db/seed.ts` (arquivo inteiro, conteúdo atual reproduzido abaixo)

**Interfaces:**
- Consumes: `clinicas`, `leads`, `conversas`, `agendamentos` de `server/src/db/schema.ts` (já existentes); `db`, `pool` de `server/src/db/client.js`.
- Produces: nenhuma interface nova consumida por outras tasks — apenas dados no banco usados pela verificação manual do usuário.

**Conteúdo atual de `server/src/db/seed.ts` (para referência do diff):**

```ts
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "./client.js";
import { clinicas } from "./schema.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O script de seed não deve rodar em produção.");
  }

  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    await db.insert(clinicas).values({
      nome: "Clínica Sorriso",
      tipo: "odontologica",
      email: EMAIL_DEV,
      passwordHash,
    });
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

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
    { nome: "Camila Duarte", telefone: "+5511912340005", status: "qualificado", criadoHorasAtras: 80 },
    { nome: "Bruno Ferreira", telefone: "+5511912340006", status: "convertido", criadoHorasAtras: 300 },
    { nome: "Larissa Prado", telefone: "+5511912340007", status: "novo", criadoHorasAtras: 30 },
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

Note: os agendamentos com status `"concluido"` recebem leads com status `"convertido"` (Marina, Bruno), e os agendamentos usam `status` values exatamente `"confirmado"`/`"cancelado"`/`"concluido"` (respeitando o CHECK constraint do banco). As mensagens de `conversas` usam `papel` exatamente `"user"`/`"assistant"` (respeitando o CHECK constraint do banco).

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Commit**

```bash
git add server/src/db/seed.ts
git commit -m "feat: estender seed com leads, conversas e agendamentos de exemplo"
```

---

### Task 2: Serviço e rota do dashboard no backend

**Files:**
- Create: `server/src/services/dashboard.ts`
- Modify: `server/src/routes/painel.ts`

**Interfaces:**
- Consumes: `db` de `server/src/db/client.js`; `agendamentos`, `conversas`, `leads` de `server/src/db/schema.js`; `requireAuth` de `server/src/middleware/require-auth.js`.
- Produces: `getDashboardData(clinicaId: string): Promise<DashboardData>`, exportado de `server/src/services/dashboard.ts`, com:
  ```ts
  interface Tendencia {
    direction: "up" | "down";
    delta: number;
  }
  interface SummaryMetricDTO {
    icon: "conversas" | "agendamentos" | "leads" | "conversao";
    label: string;
    value: number;
    format: "count" | "percent";
    trend: Tendencia;
  }
  interface FunnelStageDTO {
    stage: string;
    value: number;
  }
  interface AgendamentosDiaDTO {
    dia: string;
    quantidade: number;
  }
  interface DashboardData {
    metricas: SummaryMetricDTO[];
    funil: FunnelStageDTO[];
    agendamentosSemana: AgendamentosDiaDTO[];
  }
  ```
  Rota `GET /painel/dashboard` retorna esse `DashboardData` como JSON, consumida pelo frontend na Task 3.

**Conteúdo atual de `server/src/routes/painel.ts` (para referência do diff):**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";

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
```

- [ ] **Step 1: Criar `server/src/services/dashboard.ts` com o conteúdo completo abaixo**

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

- [ ] **Step 2: Adicionar a rota `GET /dashboard` em `server/src/routes/painel.ts`**

Substituir o conteúdo completo do arquivo por:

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

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/services/dashboard.ts server/src/routes/painel.ts
git commit -m "feat: adicionar servico e rota GET /painel/dashboard com dados reais"
```

---

### Task 3: Módulo de API do dashboard no Painel e relocação da mini-lista mockada

**Files:**
- Create: `painel/src/lib/api/dashboard.ts`
- Create: `painel/src/lib/mock-data/conversas-destaque.ts`
- Delete: `painel/src/lib/mock-data/dashboard.ts`
- Modify: `painel/src/components/dashboard/metric-pill.tsx`
- Modify: `painel/src/components/dashboard/sales-funnel.tsx`
- Modify: `painel/src/components/dashboard/agendamentos-semana-card.tsx`
- Modify: `painel/src/components/dashboard/conversas-destaque-card.tsx`

**Interfaces:**
- Consumes: `getConversasMock`, `type Conversa` de `painel/src/lib/mock-data/conversas.ts` (já existente, sem mudanças).
- Produces (para a Task 4): de `painel/src/lib/api/dashboard.ts` — tipos `SummaryMetric`, `FunnelStage`, `AgendamentosDia`, `DashboardData`; classe `SessaoExpiradaError`; função `fetchDashboardData(): Promise<DashboardData>`.

O arquivo `painel/src/lib/mock-data/dashboard.ts` deixa de existir. Seu conteúdo se divide em dois lugares: os tipos e a busca real vão para `lib/api/dashboard.ts`; a função `getConversasDestaqueDashboard` (que continua mockada, pois a mini-lista de conversas não muda neste ciclo) vai para `lib/mock-data/conversas-destaque.ts`.

- [ ] **Step 1: Criar `painel/src/lib/api/dashboard.ts` com o conteúdo completo abaixo**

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

  return resposta.json();
}

export function getMetric(metricas: SummaryMetric[], icon: SummaryMetricIcon): SummaryMetric {
  const metrica = metricas.find((item) => item.icon === icon);
  if (!metrica) {
    throw new Error(`Métrica não encontrada: ${icon}`);
  }
  return metrica;
}
```

- [ ] **Step 2: Criar `painel/src/lib/mock-data/conversas-destaque.ts` com o conteúdo completo abaixo**

```ts
import { getConversasMock, type Conversa } from "./conversas";

export function getConversasDestaqueDashboard(limite = 4): Conversa[] {
  const conversas = getConversasMock();
  const statusPeso: Record<Conversa["status"], number> = {
    pausado: 0,
    respondendo: 1,
    aguardando: 2,
  };

  return [...conversas]
    .sort((a, b) => {
      const pesoA = statusPeso[a.status];
      const pesoB = statusPeso[b.status];
      if (pesoA !== pesoB) return pesoA - pesoB;

      const ultimaA = a.mensagens[a.mensagens.length - 1]?.enviadaEm ?? "";
      const ultimaB = b.mensagens[b.mensagens.length - 1]?.enviadaEm ?? "";
      return ultimaB.localeCompare(ultimaA);
    })
    .slice(0, limite);
}
```

- [ ] **Step 3: Apagar `painel/src/lib/mock-data/dashboard.ts`**

```bash
git rm painel/src/lib/mock-data/dashboard.ts
```

- [ ] **Step 4: Atualizar `painel/src/components/dashboard/metric-pill.tsx`**

Trocar a linha de import:

```ts
import type { SummaryMetric } from "@/lib/mock-data/dashboard";
```

por:

```ts
import type { SummaryMetric } from "@/lib/api/dashboard";
```

Nenhuma outra mudança neste arquivo.

- [ ] **Step 5: Atualizar `painel/src/components/dashboard/sales-funnel.tsx`**

Trocar a linha de import:

```ts
import type { FunnelStage } from "@/lib/mock-data/dashboard";
```

por:

```ts
import type { FunnelStage } from "@/lib/api/dashboard";
```

Nenhuma outra mudança neste arquivo.

- [ ] **Step 6: Atualizar `painel/src/components/dashboard/agendamentos-semana-card.tsx` para receber os dados por prop**

Substituir o conteúdo completo do arquivo por:

```tsx
"use client";

import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AgendamentosDia, SummaryMetric } from "@/lib/api/dashboard";

interface AgendamentosSemanaCardProps {
  metric: SummaryMetric;
  dadosSemana: AgendamentosDia[];
}

export function AgendamentosSemanaCard({ metric, dadosSemana }: AgendamentosSemanaCardProps) {
  return (
    <Card className="flex flex-col transition-shadow hover:shadow-md">
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {metric.label}
          </CardTitle>
          <p className="mt-1 text-3xl font-semibold">{metric.value}</p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-muted/10">
          <CalendarCheck className="h-4 w-4 text-accent-muted" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="h-40 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={dadosSemana}
              margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            >
              <defs>
                <linearGradient id="agendamentosGradiente" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-muted)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--accent-muted)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.6}
              />
              <XAxis
                dataKey="dia"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={24}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                cursor={{ stroke: "var(--accent-muted)", strokeWidth: 1, strokeDasharray: "4 4" }}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
                labelStyle={{ color: "var(--muted-foreground)", marginBottom: 4 }}
                formatter={(value) => [`${value} agendamentos`, ""]}
              />
              <Area
                type="monotone"
                dataKey="quantidade"
                stroke="var(--accent-muted)"
                strokeWidth={2}
                fill="url(#agendamentosGradiente)"
                dot={{ r: 3, fill: "var(--accent-muted)", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <Link
          href="/agenda"
          className={buttonVariants({ variant: "outline", className: "w-full" })}
        >
          Ver agenda completa
        </Link>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 7: Atualizar `painel/src/components/dashboard/conversas-destaque-card.tsx`**

Trocar as duas linhas de import:

```ts
import { getConversasDestaqueDashboard, type SummaryMetric } from "@/lib/mock-data/dashboard";
import type { Conversa } from "@/lib/mock-data/conversas";
```

por:

```ts
import { getConversasDestaqueDashboard } from "@/lib/mock-data/conversas-destaque";
import type { Conversa } from "@/lib/mock-data/conversas";
import type { SummaryMetric } from "@/lib/api/dashboard";
```

Nenhuma outra mudança neste arquivo — a lógica da mini-lista continua idêntica e mockada.

- [ ] **Step 8: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: sem erros de tipo. Neste ponto `dashboard/page.tsx` ainda importa de `@/lib/mock-data/dashboard` (apagado) — o erro esperado é exatamente nesse arquivo, que a Task 4 corrige. Se houver qualquer outro erro de tipo (fora de `page.tsx`), corrigir antes de prosseguir.

- [ ] **Step 9: Commit**

```bash
git add painel/src/lib/api/dashboard.ts painel/src/lib/mock-data/conversas-destaque.ts painel/src/components/dashboard/metric-pill.tsx painel/src/components/dashboard/sales-funnel.tsx painel/src/components/dashboard/agendamentos-semana-card.tsx painel/src/components/dashboard/conversas-destaque-card.tsx
git commit -m "feat: criar modulo de API do dashboard e realocar mini-lista mockada"
```

Nota: `painel/src/lib/mock-data/dashboard.ts` já foi removido via `git rm` no Step 3; o commit acima registra essa remoção junto (o `git rm` já staga a exclusão).

---

### Task 4: DashboardView e wrapper da página

**Files:**
- Create: `painel/src/components/dashboard/dashboard-view.tsx`
- Modify: `painel/src/app/(painel)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `fetchDashboardData`, `getMetric`, `SessaoExpiradaError`, `type DashboardData` de `@/lib/api/dashboard` (Task 3); `MetricPill`, `SalesFunnel`, `AgendamentosSemanaCard`, `ConversasDestaqueCard` (já existentes, com as props atualizadas na Task 3).
- Produces: componente `DashboardView` (client component, sem props), consumido por `page.tsx`.

**Conteúdo atual de `painel/src/app/(painel)/dashboard/page.tsx` (para referência do diff):**

```tsx
import { AgendamentosSemanaCard } from "@/components/dashboard/agendamentos-semana-card";
import { ConversasDestaqueCard } from "@/components/dashboard/conversas-destaque-card";
import { MetricPill } from "@/components/dashboard/metric-pill";
import { SalesFunnel } from "@/components/dashboard/sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SALES_FUNNEL, SUMMARY_METRICS, getSummaryMetric } from "@/lib/mock-data/dashboard";

export default function DashboardPage() {
  const conversasMetric = getSummaryMetric("conversas");
  const agendamentosMetric = getSummaryMetric("agendamentos");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do <span className="font-marker text-brand-magenta">atendimento</span> da
          sua clínica
        </p>
      </div>

      <div className="rounded-xl border bg-dashboard-background p-5 sm:p-8">
        <div className="grid grid-cols-2 divide-y divide-border rounded-lg border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {SUMMARY_METRICS.map((metric) => (
            <MetricPill key={metric.label} metric={metric} />
          ))}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <ConversasDestaqueCard metric={conversasMetric} />
          <AgendamentosSemanaCard metric={agendamentosMetric} />
        </div>

        <Card className="mt-10">
          <CardHeader>
            <CardTitle>Funil de vendas</CardTitle>
          </CardHeader>
          <CardContent>
            <SalesFunnel data={SALES_FUNNEL} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
```

- [ ] **Step 1: Criar `painel/src/components/dashboard/dashboard-view.tsx` com o conteúdo completo abaixo**

```tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AgendamentosSemanaCard } from "./agendamentos-semana-card";
import { ConversasDestaqueCard } from "./conversas-destaque-card";
import { MetricPill } from "./metric-pill";
import { SalesFunnel } from "./sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fetchDashboardData,
  getMetric,
  SessaoExpiradaError,
  type DashboardData,
} from "@/lib/api/dashboard";

export function DashboardView() {
  const router = useRouter();
  const [dados, setDados] = useState<DashboardData | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    fetchDashboardData()
      .then(setDados)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar os dados do dashboard.
      </div>
    );
  }

  if (!dados) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando...
      </div>
    );
  }

  const conversasMetric = getMetric(dados.metricas, "conversas");
  const agendamentosMetric = getMetric(dados.metricas, "agendamentos");

  return (
    <div className="rounded-xl border bg-dashboard-background p-5 sm:p-8">
      <div className="grid grid-cols-2 divide-y divide-border rounded-lg border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {dados.metricas.map((metric) => (
          <MetricPill key={metric.label} metric={metric} />
        ))}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <ConversasDestaqueCard metric={conversasMetric} />
        <AgendamentosSemanaCard metric={agendamentosMetric} dadosSemana={dados.agendamentosSemana} />
      </div>

      <Card className="mt-10">
        <CardHeader>
          <CardTitle>Funil de vendas</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesFunnel data={dados.funil} />
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Substituir `painel/src/app/(painel)/dashboard/page.tsx` pelo conteúdo completo abaixo**

```tsx
import { DashboardView } from "@/components/dashboard/dashboard-view";

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do <span className="font-marker text-brand-magenta">atendimento</span> da
          sua clínica
        </p>
      </div>

      <DashboardView />
    </div>
  );
}
```

- [ ] **Step 3: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 4: Iniciar o painel e verificar visualmente (sem backend)**

Run: `cd painel && pnpm dev`

Acessar `/dashboard` no navegador. Como não há backend rodando nesta verificação, espera-se ver o estado de carregamento seguido do estado de erro ("Não foi possível carregar os dados do dashboard.") — isso confirma que o fetch, o loading state e o tratamento de erro funcionam sem quebrar a renderização. Parar o servidor dev depois de verificar.

- [ ] **Step 5: Commit**

```bash
git add painel/src/components/dashboard/dashboard-view.tsx "painel/src/app/(painel)/dashboard/page.tsx"
git commit -m "feat: orquestrar dashboard com dados reais via DashboardView"
```

---

### Task 5: Verificação final e documentação

**Files:**
- Modify: `server/README.md` (se existir; caso não exista, criar seção equivalente em `docs/architecture.md` ou no README raiz do projeto — usar o README do backend que já existe, documentando o seed).
- Modify: `README.md` (raiz, se existir e documentar o fluxo de setup) — adicionar nota sobre a verificação manual do dashboard.

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Localizar onde o projeto documenta o comando de seed**

Run (a partir da raiz do repositório): procurar por menções a `pnpm seed` nos arquivos `README.md` (raiz) e `server/README.md`.

- [ ] **Step 2: Adicionar, no arquivo onde `pnpm seed` já é documentado, uma nota sobre os dados de exemplo**

Adicionar um parágrafo (no local onde o `pnpm seed` já é descrito) com o seguinte texto:

```markdown
O seed agora também insere leads, conversas e agendamentos de exemplo para a clínica de desenvolvimento (apenas na primeira execução — se já existir algum lead para essa clínica, essa etapa é pulada). Isso faz o Dashboard mostrar métricas reais (não zeradas) assim que você fizer login.
```

- [ ] **Step 3: Adicionar a checklist de verificação manual do dashboard**

No mesmo arquivo, logo após a nota do Step 2, adicionar:

```markdown
### Verificar o Dashboard com dados reais

1. Suba o Postgres via Docker Compose e rode as migrations.
2. Rode `pnpm seed` (dentro de `server/`).
3. Suba o backend (`pnpm dev` em `server/`) e o painel (`pnpm dev` em `painel/`).
4. Faça login com `dona@clinicasorriso.com.br` / `duplla123`.
5. Confira que o Dashboard mostra números reais (não mockados, não zerados) e que eles batem com os dados inseridos pelo seed — por exemplo, "Agendamentos do dia" deve refletir o agendamento de hoje às 15h do lead Diego Martins.
```

- [ ] **Step 4: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "docs: documentar seed de dados de exemplo e verificacao manual do dashboard"
```
