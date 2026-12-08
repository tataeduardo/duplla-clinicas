# Cérebro do Agente Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao agente de WhatsApp um cérebro de verdade: depois que o webhook salva a mensagem do paciente, a IA (Claude/Anthropic) lê o contexto da clínica e o histórico da conversa, decide o que responder, e pode consultar disponibilidade, criar agendamentos reais ou escalar para atendimento humano.

**Architecture:** `agendamentos.ts` passa a exportar suas funções de validação (antes privadas) para o agente reaproveitar sem duplicar lógica. Um novo `lib/agente-ferramentas.ts` implementa as três ferramentas que a IA pode chamar. Um novo `lib/agente.ts` orquestra o loop de tool-calling com a Anthropic e manda a resposta final via `enviarMensagemWhatsapp` (já existente). `webhook.ts` passa a responder `200` para a Meta **antes** de disparar o processamento da IA (sem bloquear a resposta).

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS), `@anthropic-ai/sdk` (já instalado, versão ^0.32.1), modelo `claude-sonnet-5`.

**Spec:** `docs/superpowers/specs/2026-12-08-cerebro-do-agente-design.md`

## Global Constraints

- `leadId` usado em `criar_agendamento` **nunca** vem da IA — é sempre o lead da própria conversa (passado por contexto), para a IA nunca poder agendar em nome de outro paciente.
- Nenhum horário pode ser oferecido pela IA sem antes ter sido confirmado como livre via `consultar_disponibilidade` — isso é uma instrução no prompt do sistema, não uma trava de código (a trava de código real é `criar_agendamento` rodar as mesmas checagens de conflito/disponibilidade/antecedência do painel antes de inserir).
- Agendamentos criados pela ferramenta `criar_agendamento` gravam `origem: "agente_ia"`.
- Antes de chamar a IA, sempre checa `leads.status`: se já for `"aguardando_humano"`, não chama a IA — só a mensagem fica salva.
- Loop de ferramentas tem limite de 5 chamadas — se estourar sem uma resposta final em texto, escala para humano com uma mensagem genérica.
- Qualquer erro não previsto durante o processamento (falha da API da Anthropic, erro de banco, etc.) também escala o lead para `"aguardando_humano"` — nunca deixa o paciente sem notícia nenhuma por um erro silencioso.
- `POST /webhook` responde `200` para a Meta **antes** de chamar `processarMensagemAgente` — a chamada à IA roda depois, sem bloquear a resposta, com `.catch()` para nunca derrubar o processo.
- Uma mensagem duplicada (reentrega da Meta, já capturada pelo índice único de `whatsapp_message_id`) nunca aciona o processamento da IA de novo.
- Toda query/mutação roda dentro de `withClinicaContext`. Sem testes automatizados — verificação é `pnpm typecheck`/`pnpm build` mais checagem manual real (reconectando o túnel ngrok e a Meta).

---

### Task 1: Schema e migration

**Files:**
- Modify: `server/src/db/schema.ts`
- Create: `db/migrations/0009_cerebro_agente.sql`

**Interfaces:**
- Produces: `agendamentos.origem` (coluna Drizzle nova), consumida pela Task 2.

**Conteúdo atual da tabela `agendamentos` em `server/src/db/schema.ts` (para referência do diff — só essa tabela muda, o resto do arquivo fica igual):**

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

- [ ] **Step 1: Atualizar a tabela `agendamentos` em `server/src/db/schema.ts`**

Substituir o bloco acima por (adiciona `origem`, entre `observacoes` e `createdAt`):

```ts
export const agendamentos = pgTable("agendamentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  profissionalId: uuid("profissional_id").references(() => profissionais.id, { onDelete: "set null" }),
  dataHora: timestamp("data_hora", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("confirmado"),
  observacoes: text("observacoes"),
  origem: text("origem"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

Nenhuma outra tabela do arquivo muda.

- [ ] **Step 2: Criar `db/migrations/0009_cerebro_agente.sql` com o conteúdo completo abaixo**

```sql
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS origem TEXT;
```

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Aplicar a migration contra o banco local**

Run: `cd server && pnpm migrate` (ou `npx tsx src/db/migrate.ts` se o wrapper `pnpm` não mostrar saída)
Expected: saída mostra `apply 0009_cerebro_agente.sql` (as migrations anteriores aparecem como `skip ... (already applied)`). Se o Postgres local não estiver rodando, suba com `docker compose up -d` antes.

- [ ] **Step 5: Commit**

```bash
git add server/src/db/schema.ts db/migrations/0009_cerebro_agente.sql
git commit -m "feat: adicionar coluna origem em agendamentos"
```

---

### Task 2: Ferramentas do agente

**Files:**
- Modify: `server/src/routes/agendamentos.ts`
- Create: `server/src/lib/agente-ferramentas.ts`

**Interfaces:**
- Consumes: `agendamentos`, `leads`, `profissionais`, `profissionalDisponibilidade` de `../db/schema.js`; `type Tx` de `../db/tenant-context.js`; `validarAntecedenciaMinima`, `verificarConflito`, `verificarDisponibilidade` de `../routes/agendamentos.js` (passam a ser exportadas nesta task).
- Produces: `FERRAMENTAS: Anthropic.Tool[]` (as 3 definições de ferramenta) e `executarFerramenta(tx, nome, input, contexto): Promise<unknown>`. Consumidos pela Task 3.

**Conteúdo atual de `server/src/routes/agendamentos.ts` (trecho relevante — só as três funções abaixo mudam, de privadas para exportadas; o resto do arquivo, incluindo `buscarConfiguracoesAgenda` e todas as rotas HTTP, fica exatamente igual):**

```ts
function validarAntecedenciaMinima(
  dataHora: Date,
  antecedenciaMinimaHoras: number,
): { valido: true } | { valido: false; mensagem: string } {
```

```ts
async function verificarConflito(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  duracaoMinutos: number,
  agendamentoIdExcluido?: string,
): Promise<boolean> {
```

```ts
async function verificarDisponibilidade(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  duracaoMinutos: number,
): Promise<boolean> {
```

- [ ] **Step 1: Exportar as três funções em `server/src/routes/agendamentos.ts`**

Adicionar a palavra `export` antes de cada uma das três declarações acima (`validarAntecedenciaMinima`, `verificarConflito`, `verificarDisponibilidade`). `buscarConfiguracoesAgenda` **não muda** — continua privada, já que nada fora deste arquivo precisa dela (o agente busca os campos da clínica que precisa com sua própria query, na Task 3). Nenhuma outra linha do arquivo muda — nem o corpo dessas funções, nem nenhuma das rotas HTTP.

- [ ] **Step 2: Criar `server/src/lib/agente-ferramentas.ts` com o conteúdo completo abaixo**

```ts
import type Anthropic from "@anthropic-ai/sdk";
import { and, eq, gte, lt, ne } from "drizzle-orm";
import { agendamentos, leads, profissionais, profissionalDisponibilidade } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import {
  validarAntecedenciaMinima,
  verificarConflito,
  verificarDisponibilidade,
} from "../routes/agendamentos.js";

export const FERRAMENTAS: Anthropic.Tool[] = [
  {
    name: "consultar_disponibilidade",
    description: "Lista os horários livres de um profissional em uma data específica.",
    input_schema: {
      type: "object",
      properties: {
        profissionalId: { type: "string", description: "ID do profissional" },
        data: { type: "string", description: "Data no formato YYYY-MM-DD" },
      },
      required: ["profissionalId", "data"],
    },
  },
  {
    name: "criar_agendamento",
    description: "Cria um agendamento novo para o paciente desta conversa.",
    input_schema: {
      type: "object",
      properties: {
        profissionalId: { type: "string", description: "ID do profissional" },
        dataHora: { type: "string", description: "Data e hora no formato ISO 8601" },
        observacoes: { type: "string", description: "Observações opcionais" },
      },
      required: ["profissionalId", "dataHora"],
    },
  },
  {
    name: "escalar_para_humano",
    description:
      "Marca a conversa para atendimento humano quando o agente não consegue ajudar ou a situação exige atenção humana.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string", description: "Motivo da escalada" },
      },
      required: ["motivo"],
    },
  },
];

export interface ContextoFerramenta {
  clinicaId: string;
  leadId: string;
  duracaoMinutos: number;
  antecedenciaMinimaHoras: number;
}

async function consultarDisponibilidade(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  data: string,
  duracaoMinutos: number,
): Promise<string[]> {
  const dataBase = new Date(`${data}T00:00:00`);
  if (Number.isNaN(dataBase.getTime())) return [];

  const diaSemana = dataBase.getDay();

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

  if (blocos.length === 0) return [];

  const inicioDia = new Date(dataBase);
  const fimDia = new Date(dataBase);
  fimDia.setDate(fimDia.getDate() + 1);

  const agendamentosDoDia = await tx
    .select({ dataHora: agendamentos.dataHora })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        eq(agendamentos.profissionalId, profissionalId),
        ne(agendamentos.status, "cancelado"),
        gte(agendamentos.dataHora, inicioDia),
        lt(agendamentos.dataHora, fimDia),
      ),
    );

  const duracaoMs = duracaoMinutos * 60 * 1000;
  const conflitaComExistente = (horarioCandidato: Date): boolean =>
    agendamentosDoDia.some(
      (a) => Math.abs(a.dataHora.getTime() - horarioCandidato.getTime()) < duracaoMs,
    );

  const horariosLivres: string[] = [];

  for (const bloco of blocos) {
    const [horaIni, minIni] = bloco.horaInicio.slice(0, 5).split(":").map(Number);
    const [horaFim, minFim] = bloco.horaFim.slice(0, 5).split(":").map(Number);

    const inicioBloco = new Date(dataBase);
    inicioBloco.setHours(horaIni, minIni, 0, 0);
    const fimBloco = new Date(dataBase);
    fimBloco.setHours(horaFim, minFim, 0, 0);

    let cursor = new Date(inicioBloco);
    while (cursor.getTime() + duracaoMs <= fimBloco.getTime()) {
      if (!conflitaComExistente(cursor)) {
        horariosLivres.push(cursor.toISOString());
      }
      cursor = new Date(cursor.getTime() + duracaoMs);
    }
  }

  return horariosLivres;
}

async function criarAgendamentoViaAgente(
  tx: Tx,
  clinicaId: string,
  leadId: string,
  profissionalId: string,
  dataHora: Date,
  observacoes: string | undefined,
  duracaoMinutos: number,
  antecedenciaMinimaHoras: number,
): Promise<{ sucesso: true; id: string } | { sucesso: false; mensagem: string }> {
  const antecedencia = validarAntecedenciaMinima(dataHora, antecedenciaMinimaHoras);
  if (!antecedencia.valido) {
    return { sucesso: false, mensagem: antecedencia.mensagem };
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
    return { sucesso: false, mensagem: "Profissional não encontrado" };
  }

  const temConflito = await verificarConflito(tx, clinicaId, profissionalId, dataHora, duracaoMinutos);
  if (temConflito) {
    return { sucesso: false, mensagem: "Profissional já tem agendamento nesse horário" };
  }

  const disponivel = await verificarDisponibilidade(tx, clinicaId, profissionalId, dataHora, duracaoMinutos);
  if (!disponivel) {
    return { sucesso: false, mensagem: "Fora do horário de atendimento do profissional" };
  }

  const [criado] = await tx
    .insert(agendamentos)
    .values({
      clinicaId,
      leadId,
      profissionalId,
      dataHora,
      observacoes: observacoes ?? null,
      status: "confirmado",
      origem: "agente_ia",
    })
    .returning({ id: agendamentos.id });

  return { sucesso: true, id: criado.id };
}

async function escalarParaHumano(tx: Tx, clinicaId: string, leadId: string): Promise<void> {
  await tx
    .update(leads)
    .set({ status: "aguardando_humano" })
    .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
}

export async function executarFerramenta(
  tx: Tx,
  nome: string,
  input: unknown,
  contexto: ContextoFerramenta,
): Promise<unknown> {
  const entrada = (input ?? {}) as Record<string, unknown>;

  switch (nome) {
    case "consultar_disponibilidade": {
      const profissionalId = String(entrada.profissionalId ?? "");
      const data = String(entrada.data ?? "");
      const horarios = await consultarDisponibilidade(
        tx,
        contexto.clinicaId,
        profissionalId,
        data,
        contexto.duracaoMinutos,
      );
      return { horariosLivres: horarios };
    }

    case "criar_agendamento": {
      const profissionalId = String(entrada.profissionalId ?? "");
      const dataHora = new Date(String(entrada.dataHora ?? ""));
      if (Number.isNaN(dataHora.getTime())) {
        return { sucesso: false, mensagem: "Data/hora inválida" };
      }
      const observacoes = typeof entrada.observacoes === "string" ? entrada.observacoes : undefined;

      return criarAgendamentoViaAgente(
        tx,
        contexto.clinicaId,
        contexto.leadId,
        profissionalId,
        dataHora,
        observacoes,
        contexto.duracaoMinutos,
        contexto.antecedenciaMinimaHoras,
      );
    }

    case "escalar_para_humano": {
      await escalarParaHumano(tx, contexto.clinicaId, contexto.leadId);
      return { sucesso: true };
    }

    default:
      return { sucesso: false, mensagem: `Ferramenta desconhecida: ${nome}` };
  }
}
```

Note: `criarAgendamentoViaAgente` recebe `leadId` do `ContextoFerramenta` (montado pela Task 3 a partir da conversa, nunca de `input` da IA) — a ferramenta `criar_agendamento` não aceita `leadId` como parâmetro, só `profissionalId`/`dataHora`/`observacoes`. Isso é o que garante que a IA nunca agenda em nome de outro paciente.

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/agendamentos.ts server/src/lib/agente-ferramentas.ts
git commit -m "feat: exportar funcoes de validacao de agenda e adicionar ferramentas do agente de IA"
```

---

### Task 3: Orquestração do agente e disparo no webhook

**Files:**
- Create: `server/src/lib/agente.ts`
- Modify: `server/src/routes/webhook.ts`

**Interfaces:**
- Consumes: `FERRAMENTAS`, `executarFerramenta`, `type ContextoFerramenta` de `./agente-ferramentas.js` (Task 2); `enviarMensagemWhatsapp` de `./whatsapp.js`; `clinicas`, `conversas`, `leads`, `profissionais` de `../db/schema.js`; `type Tx`, `withClinicaContext` de `../db/tenant-context.js`.
- Produces: `processarMensagemAgente(clinicaId: string, leadId: string, telefone: string): Promise<void>`, consumida por `webhook.ts`.

**Conteúdo atual de `server/src/routes/webhook.ts` (para referência do diff):**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas, conversas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { encontrarOuCriarLead, verificarAssinaturaWebhook } from "../lib/whatsapp.js";

export const webhookRouter = Router();

const CODIGO_VIOLACAO_UNICA = "23505";

interface MensagemWhatsapp {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
}

interface ChangeWhatsapp {
  value: {
    metadata?: { phone_number_id?: string };
    messages?: MensagemWhatsapp[];
  };
}

interface PayloadWebhook {
  entry?: { changes?: ChangeWhatsapp[] }[];
}

webhookRouter.get("/", (req, res) => {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (verifyToken && mode === "subscribe" && token === verifyToken) {
    res.status(200).type("text/plain").send(challenge);
    return;
  }

  res.sendStatus(403);
});

webhookRouter.post("/", async (req, res, next) => {
  try {
    const assinatura = req.header("x-hub-signature-256");

    if (!req.rawBody || !verificarAssinaturaWebhook(req.rawBody, assinatura)) {
      res.sendStatus(401);
      return;
    }

    const payload = req.body as PayloadWebhook;

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const phoneNumberId = change.value.metadata?.phone_number_id;
        const mensagens = change.value.messages ?? [];

        if (!phoneNumberId || mensagens.length === 0) continue;

        const [clinica] = await db
          .select({ id: clinicas.id })
          .from(clinicas)
          .where(eq(clinicas.whatsappPhoneNumberId, phoneNumberId))
          .limit(1);

        if (!clinica) continue;

        for (const mensagem of mensagens) {
          if (mensagem.type !== "text" || !mensagem.text) continue;

          const texto = mensagem.text.body;

          await withClinicaContext(clinica.id, async (tx) => {
            const leadId = await encontrarOuCriarLead(tx, clinica.id, mensagem.from);

            try {
              await tx.insert(conversas).values({
                clinicaId: clinica.id,
                leadId,
                papel: "user",
                conteudo: texto,
                whatsappMessageId: mensagem.id,
              });
            } catch (err) {
              if ((err as { code?: string }).code !== CODIGO_VIOLACAO_UNICA) {
                throw err;
              }
            }
          });
        }
      }
    }

    res.sendStatus(200);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 1: Criar `server/src/lib/agente.ts` com o conteúdo completo abaixo**

```ts
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import { clinicas, conversas, leads, profissionais } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { enviarMensagemWhatsapp } from "./whatsapp.js";
import { FERRAMENTAS, executarFerramenta, type ContextoFerramenta } from "./agente-ferramentas.js";

const MODELO_ANTHROPIC = "claude-sonnet-5";
const MAX_CHAMADAS_FERRAMENTA = 5;
const MAX_MENSAGENS_HISTORICO = 20;

interface ConfigClinicaAgente {
  promptCustomizado: string | null;
  horarioFuncionamento: unknown;
  servicosPrestados: string[] | null;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
}

interface ProfissionalContexto {
  id: string;
  nome: string;
  especialidade: string;
}

function montarSystemPrompt(
  clinica: ConfigClinicaAgente,
  profissionaisAtivos: ProfissionalContexto[],
): string {
  const listaProfissionais = profissionaisAtivos
    .map((p) => `- ${p.nome} (id: ${p.id}, especialidade: ${p.especialidade})`)
    .join("\n");

  const servicos = clinica.servicosPrestados?.length
    ? clinica.servicosPrestados.join(", ")
    : "não informado";

  return `Você é o agente de atendimento via WhatsApp desta clínica.

${clinica.promptCustomizado ?? "Seja educado, claro e objetivo."}

Data e hora atual: ${new Date().toISOString()}

Horário de funcionamento: ${JSON.stringify(clinica.horarioFuncionamento ?? "não informado")}
Serviços prestados: ${servicos}
Duração padrão de cada consulta: ${clinica.duracaoPadraoMinutos} minutos

Profissionais disponíveis:
${listaProfissionais || "nenhum profissional cadastrado"}

Regras importantes:
- Nunca invente um serviço ou preço que não esteja na lista de serviços prestados.
- Nunca ofereça um horário sem antes confirmar que está livre usando a ferramenta consultar_disponibilidade.
- Se não souber responder algo, ou a situação exigir atenção humana (reclamação, urgência, pedido fora do escopo), use a ferramenta escalar_para_humano e avise o paciente que vai verificar e retornar.
- Você só pode criar agendamentos novos. Não é possível cancelar ou remarcar pelo WhatsApp ainda — para isso, oriente o paciente a entrar em contato diretamente com a clínica.`;
}

async function buscarHistorico(
  tx: Tx,
  clinicaId: string,
  leadId: string,
): Promise<Anthropic.MessageParam[]> {
  const mensagens = await tx
    .select({ papel: conversas.papel, conteudo: conversas.conteudo })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
    .orderBy(desc(conversas.createdAt))
    .limit(MAX_MENSAGENS_HISTORICO);

  return mensagens.reverse().map((m) => ({
    role: m.papel === "assistant" ? "assistant" : "user",
    content: m.conteudo,
  }));
}

export async function processarMensagemAgente(
  clinicaId: string,
  leadId: string,
  telefone: string,
): Promise<void> {
  try {
    const lead = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .select({ status: leads.status })
        .from(leads)
        .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
      return linha ?? null;
    });

    if (!lead || lead.status === "aguardando_humano") return;

    const contexto = await withClinicaContext(clinicaId, async (tx) => {
      const [clinicaLinha] = await tx
        .select({
          promptCustomizado: clinicas.promptCustomizado,
          horarioFuncionamento: clinicas.horarioFuncionamento,
          servicosPrestados: clinicas.servicosPrestados,
          duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
          antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
        })
        .from(clinicas)
        .where(eq(clinicas.id, clinicaId));

      const listaProfissionais = await tx
        .select({
          id: profissionais.id,
          nome: profissionais.nome,
          especialidade: profissionais.especialidade,
        })
        .from(profissionais)
        .where(and(eq(profissionais.clinicaId, clinicaId), eq(profissionais.ativo, true)))
        .orderBy(asc(profissionais.nome));

      const historicoMensagens = await buscarHistorico(tx, clinicaId, leadId);

      return {
        clinica: clinicaLinha ?? null,
        profissionaisAtivos: listaProfissionais,
        historico: historicoMensagens,
      };
    });

    if (!contexto.clinica) return;

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const systemPrompt = montarSystemPrompt(contexto.clinica, contexto.profissionaisAtivos);
    const contextoFerramenta: ContextoFerramenta = {
      clinicaId,
      leadId,
      duracaoMinutos: contexto.clinica.duracaoPadraoMinutos,
      antecedenciaMinimaHoras: contexto.clinica.antecedenciaMinimaHoras,
    };

    const mensagens: Anthropic.MessageParam[] = [...contexto.historico];
    let textoFinal: string | null = null;

    for (let chamada = 0; chamada < MAX_CHAMADAS_FERRAMENTA; chamada++) {
      const resposta = await anthropic.messages.create({
        model: MODELO_ANTHROPIC,
        max_tokens: 1024,
        system: systemPrompt,
        tools: FERRAMENTAS,
        messages: mensagens,
      });

      const blocosTexto = resposta.content.filter(
        (b): b is Anthropic.TextBlock => b.type === "text",
      );
      const blocosFerramenta = resposta.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );

      if (blocosFerramenta.length === 0) {
        textoFinal = blocosTexto.map((b) => b.text).join("\n").trim() || null;
        break;
      }

      mensagens.push({
        role: "assistant",
        content: resposta.content.map((bloco) =>
          bloco.type === "text"
            ? { type: "text" as const, text: bloco.text }
            : { type: "tool_use" as const, id: bloco.id, name: bloco.name, input: bloco.input },
        ),
      });

      const resultadosFerramentas: Anthropic.ToolResultBlockParam[] = [];

      for (const bloco of blocosFerramenta) {
        const resultado = await withClinicaContext(clinicaId, (tx) =>
          executarFerramenta(tx, bloco.name, bloco.input, contextoFerramenta),
        );

        resultadosFerramentas.push({
          type: "tool_result",
          tool_use_id: bloco.id,
          content: JSON.stringify(resultado),
        });
      }

      mensagens.push({ role: "user", content: resultadosFerramentas });
    }

    if (!textoFinal) {
      textoFinal =
        "Desculpe, não consegui finalizar sua solicitação agora. Nossa equipe vai te retornar em breve.";
      await withClinicaContext(clinicaId, (tx) =>
        executarFerramenta(tx, "escalar_para_humano", { motivo: "limite de tentativas atingido" }, contextoFerramenta),
      );
    }

    await enviarMensagemWhatsapp(clinicaId, telefone, textoFinal);
  } catch (err) {
    console.error("erro ao processar mensagem do agente:", err);
    await withClinicaContext(clinicaId, (tx) =>
      executarFerramenta(
        tx,
        "escalar_para_humano",
        { motivo: "erro inesperado no processamento" },
        { clinicaId, leadId, duracaoMinutos: 30, antecedenciaMinimaHoras: 0 },
      ),
    ).catch(() => {
      // já estamos no tratamento de erro mais externo; se isso também falhar, não há mais nada a fazer
    });
  }
}
```

Note: no `catch` mais externo, `executarFerramenta(tx, "escalar_para_humano", ...)` é chamado com um `ContextoFerramenta` com `duracaoMinutos`/`antecedenciaMinimaHoras` fixos (`30`/`0`) só porque a ferramenta `escalar_para_humano` não usa esses dois campos — são obrigatórios no tipo mas irrelevantes nesse caminho de erro.

- [ ] **Step 2: Substituir `server/src/routes/webhook.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas, conversas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { encontrarOuCriarLead, verificarAssinaturaWebhook } from "../lib/whatsapp.js";
import { processarMensagemAgente } from "../lib/agente.js";

export const webhookRouter = Router();

const CODIGO_VIOLACAO_UNICA = "23505";

interface MensagemWhatsapp {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
}

interface ChangeWhatsapp {
  value: {
    metadata?: { phone_number_id?: string };
    messages?: MensagemWhatsapp[];
  };
}

interface PayloadWebhook {
  entry?: { changes?: ChangeWhatsapp[] }[];
}

interface ProcessamentoPendente {
  clinicaId: string;
  leadId: string;
  telefone: string;
}

webhookRouter.get("/", (req, res) => {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (verifyToken && mode === "subscribe" && token === verifyToken) {
    res.status(200).type("text/plain").send(challenge);
    return;
  }

  res.sendStatus(403);
});

webhookRouter.post("/", async (req, res, next) => {
  try {
    const assinatura = req.header("x-hub-signature-256");

    if (!req.rawBody || !verificarAssinaturaWebhook(req.rawBody, assinatura)) {
      res.sendStatus(401);
      return;
    }

    const payload = req.body as PayloadWebhook;
    const pendentes: ProcessamentoPendente[] = [];

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const phoneNumberId = change.value.metadata?.phone_number_id;
        const mensagens = change.value.messages ?? [];

        if (!phoneNumberId || mensagens.length === 0) continue;

        const [clinica] = await db
          .select({ id: clinicas.id })
          .from(clinicas)
          .where(eq(clinicas.whatsappPhoneNumberId, phoneNumberId))
          .limit(1);

        if (!clinica) continue;

        for (const mensagem of mensagens) {
          if (mensagem.type !== "text" || !mensagem.text) continue;

          const texto = mensagem.text.body;

          await withClinicaContext(clinica.id, async (tx) => {
            const leadId = await encontrarOuCriarLead(tx, clinica.id, mensagem.from);

            try {
              await tx.insert(conversas).values({
                clinicaId: clinica.id,
                leadId,
                papel: "user",
                conteudo: texto,
                whatsappMessageId: mensagem.id,
              });
              pendentes.push({ clinicaId: clinica.id, leadId, telefone: mensagem.from });
            } catch (err) {
              if ((err as { code?: string }).code !== CODIGO_VIOLACAO_UNICA) {
                throw err;
              }
              // mensagem duplicada (reentrega da Meta) - não reprocessa com a IA
            }
          });
        }
      }
    }

    res.sendStatus(200);

    for (const pendente of pendentes) {
      processarMensagemAgente(pendente.clinicaId, pendente.leadId, pendente.telefone).catch((err) => {
        console.error("erro ao processar mensagem do agente:", err);
      });
    }
  } catch (err) {
    next(err);
  }
});
```

Note: `pendentes.push(...)` só roda dentro do `try` que insere a mensagem com sucesso — se o insert falhar por duplicata (`23505`), o `catch` interno absorve o erro e a mensagem correspondente NUNCA entra em `pendentes`, então uma reentrega da Meta nunca aciona o processamento da IA de novo. O `res.sendStatus(200)` roda antes do loop que dispara `processarMensagemAgente`, e cada chamada tem seu próprio `.catch()` — nenhuma delas pode travar a resposta já enviada nem derrubar o processo.

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/lib/agente.ts server/src/routes/webhook.ts
git commit -m "feat: adicionar orquestracao do agente de IA e disparar apos salvar mensagem recebida"
```

---

### Task 4: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre o Cérebro do Agente**

Adicionar, próximo às seções já existentes, o seguinte bloco:

```markdown
### Cérebro do agente

Depois que `POST /webhook` salva a mensagem recebida e responde `200`
para a Meta, o processamento da IA roda em seguida (sem bloquear a
resposta). O agente (Claude/Anthropic, modelo `claude-sonnet-5`) recebe
como contexto o prompt customizado, horário de funcionamento, serviços
prestados, profissionais ativos e o histórico da conversa, e pode
chamar três ferramentas: `consultar_disponibilidade`,
`criar_agendamento` (sempre reaproveitando as mesmas checagens de
conflito/disponibilidade/antecedência já usadas no painel, grava
`origem: "agente_ia"`) e `escalar_para_humano` (marca
`leads.status = "aguardando_humano"` — a partir daí o lead para de
receber resposta automática até um humano resolver, hoje só manual no
banco). Qualquer erro inesperado no processamento também escala para
humano automaticamente.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar o Cérebro do Agente

1. Reconecte o túnel ngrok e atualize o "URL de callback" no painel da
   Meta (a URL muda a cada sessão nova de túnel — ver
   `docs/superpowers/specs/2026-09-03-fundacao-whatsapp-design.md`
   para o passo a passo original).
2. Mande "Qual o horário de funcionamento?" pelo WhatsApp e confirme
   que a resposta reflete o que está cadastrado em Configurações.
3. Peça pra marcar uma consulta; confirme que o agente consulta
   disponibilidade antes de propor horário, cria o agendamento de
   verdade (visível na Agenda do painel, com `origem: "agente_ia"` no
   banco), e confirma pro paciente.
4. Tente marcar um horário já ocupado e confirme que o agente percebe
   e oferece outro.
5. Pergunte algo fora do escopo (ex.: uma reclamação) e confirme que o
   agente avisa que vai verificar, marca o lead como
   `"aguardando_humano"` (`SELECT status FROM leads WHERE id = '...'`),
   e que uma mensagem seguinte desse mesmo paciente não gera nova
   resposta automática.
```

- [ ] **Step 3: Rodar o typecheck do backend como verificação final da branch**

Run: `cd server && pnpm typecheck`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/README.md
git commit -m "docs: documentar cerebro do agente e checklist de verificacao"
```
