# Leads/Conversas no painel — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar a tela de Conversas já existente (hoje mockada) no painel a dados reais, com controle explícito de pausar/retomar o agente de IA e envio manual de mensagem pelo WhatsApp.

**Architecture:** Novo campo `leads.agente_pausado` substitui o uso de `leads.status` como estado de conversa (que volta a representar só o funil de CRM). Novo endpoint `server/src/routes/conversas.ts` expõe listagem, detalhe, pausar/retomar e envio manual, reaproveitando `enviarMensagemWhatsapp` já existente. O frontend troca os dados mock por chamadas reais nos componentes já construídos (`conversas-view.tsx`, `conversa-list.tsx`, `conversa-detail.tsx`, `status-badge.tsx`, `conversas-destaque-card.tsx`), com polling simples no lugar de WebSocket.

**Tech Stack:** Express + Drizzle ORM + PostgreSQL (backend), Next.js App Router + React + sonner (frontend). Sem framework de testes automatizados no projeto (confirmado: nenhum arquivo `*.test.ts`/`*.spec.ts` existe em `server/` ou `painel/`) — cada sub-projeto anterior deste repositório (Configurações da Clínica, Fundação WhatsApp, Cérebro do Agente) verificou via `pnpm typecheck`/`pnpm build` mais verificação manual real, e este plano segue o mesmo padrão, como o spec já define na sua seção de Verificação.

**Spec:** `docs/superpowers/specs/2026-12-09-conversas-painel-design.md`

## Global Constraints

- Toda rota nova exige `requireAuth` e filtra por `clinicaId` explicitamente no `WHERE` (nunca confiar só em RLS), seguindo o padrão de `server/src/routes/agendamentos.ts`.
- Toda query de escrita/leitura usa `withClinicaContext(clinicaId, callback)`; nenhuma chamada de rede (ex. `enviarMensagemWhatsapp`) pode ficar dentro do callback de uma transação — valida tudo primeiro, sai da transação, só então faz a chamada HTTP.
- `leads.status` não ganha nenhum valor novo neste ciclo — o estado de conversa vive exclusivamente em `leads.agente_pausado`.
- Sem framework de testes novo: cada task termina com `pnpm typecheck` (ambos os pacotes, conforme a task toque) e um passo de verificação manual real (curl/psql ou uso da tela).
- Nomes de variáveis, funções e campos de API em português, seguindo a convenção já estabelecida em todo o restante do código (`leadId`, `agentePausado`, `enviadoPorHumano`, etc.).

## Review Focus

- **Lead sem nenhuma mensagem ainda** (`origem: "manual"` criado direto no painel, nunca trocou WhatsApp): a listagem e o detalhe não podem quebrar com `ultimaMensagem`/`janela24hExpiraEm` nulos — Task 3 testa esse caso explicitamente.
- **Tentar mandar mensagem manual sem pausar antes**: deve retornar `409`, nunca enviar de verdade pelo WhatsApp — Task 3 testa.
- **Janela de 24h expirada**: tanto o backend (bloqueia o envio com `409`) quanto o frontend (desabilita o campo com aviso) — Task 3 e Task 5 testam cada lado.
- **Lead de outra clínica** (`leadId` de uma clínica B passado pra rota de uma sessão autenticada como clínica A): todas as 4 rotas devem responder `404`, nunca vazar dado ou aceitar a ação — Task 3 testa explicitamente com dois leads de clínicas diferentes.
- **Mensagem salva pelo agente de IA via `escalar_para_humano` depois da mudança de campo**: confirmar que `agentePausado` vira `true` de verdade (não mais `status`) e que o portão de entrada do agente (`processarMensagemAgenteInterno`) respeita isso — Task 1 testa com uma chamada direta à função.

---

### Task 1: Separar o estado de conversa do funil de CRM

**Files:**
- Create: `db/migrations/0010_conversas_painel.sql`
- Modify: `server/src/db/schema.ts`
- Modify: `server/src/lib/agente.ts`
- Modify: `server/src/lib/agente-ferramentas.ts`

**Interfaces:**
- Produces: `leads.agentePausado: boolean` (campo Drizzle, coluna `agente_pausado`) e `conversas.enviadoPorHumano: boolean` (campo Drizzle, coluna `enviado_por_humano`) — usados por todas as tasks seguintes.
- Produces: `escalarParaHumano(tx, clinicaId, leadId, motivo)` em `agente-ferramentas.ts` passa a setar `agentePausado = true` (assinatura inalterada).

- [ ] **Step 1: Escrever a migração SQL**

```sql
ALTER TABLE leads ADD COLUMN IF NOT EXISTS agente_pausado BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE conversas ADD COLUMN IF NOT EXISTS enviado_por_humano BOOLEAN NOT NULL DEFAULT false;

UPDATE leads SET agente_pausado = true, status = 'novo'
WHERE status = 'aguardando_humano';
```

Salvar em `db/migrations/0010_conversas_painel.sql`.

- [ ] **Step 2: Rodar a migração e verificar**

Run: `pnpm --filter duplla-clinicas-server migrate` (ou o comando de migração já usado nas migrações anteriores deste projeto — conferir `server/package.json`, script `migrate`).
Expected: sem erro; `docker exec duplla-clinicas-postgres-1 psql -U duplla -d duplla_clinicas -c "\d leads"` mostra a coluna `agente_pausado`; `\d conversas` mostra `enviado_por_humano`.

- [ ] **Step 3: Atualizar `server/src/db/schema.ts`**

Em `leads`, adicionar (junto aos outros campos boolean, no mesmo estilo de `ativo` em `profissionais`):
```ts
agentePausado: boolean("agente_pausado").notNull().default(false),
```
Em `conversas`, adicionar:
```ts
enviadoPorHumano: boolean("enviado_por_humano").notNull().default(false),
```

- [ ] **Step 4: Atualizar `server/src/lib/agente.ts`**

Em `processarMensagemAgenteInterno`, trocar a leitura e a checagem do portão de entrada:
```ts
const [linha] = await tx
  .select({ agentePausado: leads.agentePausado })
  .from(leads)
  .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
return linha ?? null;
```
e a checagem:
```ts
if (!lead || lead.agentePausado) return;
```
(substitui `lead.status === "aguardando_humano"`, que deixa de existir no código).

- [ ] **Step 5: Atualizar `server/src/lib/agente-ferramentas.ts`**

Em `escalarParaHumano`, trocar:
```ts
await tx
  .update(leads)
  .set({ agentePausado: true })
  .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
```
(a inserção da mensagem `[Sistema] ...` em `conversas` logo abaixo continua igual, sem mudança).

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter duplla-clinicas-server typecheck`
Expected: sem erros.

- [ ] **Step 7: Verificação manual do portão de entrada**

Criar um script throwaway em `server/scratch-verify-task1.ts` (não commitar — apagar ao final):
```ts
import "dotenv/config";
import { withClinicaContext } from "./src/db/tenant-context.js";
import { leads } from "./src/db/schema.js";
import { and, eq } from "drizzle-orm";

const clinicaId = process.argv[2];
const leadId = process.argv[3];

await withClinicaContext(clinicaId, async (tx) => {
  await tx.update(leads).set({ agentePausado: true }).where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
});
console.log("agentePausado setado para true");
```
Run: `tsx server/scratch-verify-task1.ts <clinicaId> <leadId>` (usar um lead de teste real já existente no banco) e depois `docker exec duplla-clinicas-postgres-1 psql -U duplla -d duplla_clinicas -c "SELECT agente_pausado, status FROM leads WHERE id = '<leadId>'"` — confirmar `agente_pausado = t` e `status` não virou `aguardando_humano`. Apagar `scratch-verify-task1.ts` depois.

- [ ] **Step 8: Commit**

```bash
git add db/migrations/0010_conversas_painel.sql server/src/db/schema.ts server/src/lib/agente.ts server/src/lib/agente-ferramentas.ts
git commit -m "feat: separar estado de pausa do agente do funil de CRM em leads.agente_pausado"
```

---

### Task 2: `enviarMensagemWhatsapp` registra quem mandou a mensagem

**Files:**
- Modify: `server/src/lib/whatsapp.ts`

**Interfaces:**
- Consumes: nenhuma interface nova de outras tasks.
- Produces: `enviarMensagemWhatsapp(clinicaId: string, telefone: string, texto: string, enviadoPorHumano?: boolean): Promise<void>` — Task 3 usa `enviadoPorHumano = true` ao mandar mensagem manual pelo painel; todas as chamadas existentes (`agente.ts`, `clinica.ts`) continuam passando só 3 argumentos e herdam o default `false`, sem precisar de nenhuma mudança nelas.

- [ ] **Step 1: Atualizar a assinatura e o insert em `enviarMensagemWhatsapp`**

```ts
export async function enviarMensagemWhatsapp(
  clinicaId: string,
  telefone: string,
  texto: string,
  enviadoPorHumano = false,
): Promise<void> {
```
No bloco final que insere em `conversas`, adicionar o campo:
```ts
await tx.insert(conversas).values({
  clinicaId,
  leadId,
  papel: "assistant",
  conteudo: texto,
  enviadoPorHumano,
});
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter duplla-clinicas-server typecheck`
Expected: sem erros (os dois call-sites existentes em `agente.ts` e `clinica.ts` continuam compilando sem alteração, pois o novo parâmetro é opcional).

- [ ] **Step 3: Commit**

```bash
git add server/src/lib/whatsapp.ts
git commit -m "feat: enviarMensagemWhatsapp registra se a mensagem foi enviada por um humano"
```

---

### Task 3: Rotas de Conversas no backend

**Files:**
- Create: `server/src/routes/conversas.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `leads.agentePausado`, `conversas.enviadoPorHumano` (Task 1); `enviarMensagemWhatsapp(clinicaId, telefone, texto, enviadoPorHumano)` (Task 2); `withClinicaContext`, `Tx` de `../db/tenant-context.js`; `requireAuth` de `../middleware/require-auth.js`.
- Produces (formato JSON exato, consumido pela Task 4):
  - `GET /painel/conversas` → `200` com array de
    `{ leadId: string; nome: string | null; telefone: string; status: "ativo" | "pausado"; ultimaMensagem: { conteudo: string; enviadaEm: string } | null; janela24hExpiraEm: string | null }`, ordenado da mensagem mais recente para a mais antiga (lead sem nenhuma mensagem vai por último).
  - `GET /painel/conversas/:leadId` → `200` com
    `{ lead: { id: string; nome: string | null; telefone: string; status: "ativo" | "pausado"; janela24hExpiraEm: string | null }; mensagens: Array<{ id: string; origem: "lead" | "agente" | "clinica"; conteudo: string; enviadaEm: string }> }` (mensagens em ordem cronológica); `404 { error: "Lead não encontrado" }` se o lead não existir nesta clínica.
  - `POST /painel/conversas/:leadId/pausar` → `200 { id: string }`; `404 { error: "Lead não encontrado" }`.
  - `POST /painel/conversas/:leadId/retomar` → `200 { id: string }`; `404 { error: "Lead não encontrado" }`.
  - `POST /painel/conversas/:leadId/mensagens` body `{ texto: string }` → `201 { id: string }`; `400 { error: "Campo 'texto' é obrigatório" }`; `404 { error: "Lead não encontrado" }`; `409 { error: "O agente precisa estar pausado para enviar uma mensagem manual" }`; `409 { error: "A janela de 24 horas para responder esse paciente expirou" }`; `502 { error: string }` se `enviarMensagemWhatsapp` lançar `WhatsappEnvioError` (mensagem do erro repassada).

- [ ] **Step 1: Criar `server/src/routes/conversas.ts` com a listagem**

```ts
import { Router } from "express";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { conversas, leads } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { enviarMensagemWhatsapp, WhatsappEnvioError } from "../lib/whatsapp.js";

export const conversasRouter = Router();

const JANELA_24H_MS = 24 * 60 * 60 * 1000;

interface LinhaUltimaMensagem {
  lead_id: string;
  conteudo: string;
  created_at: Date;
}

interface ResumoConversa {
  leadId: string;
  nome: string | null;
  telefone: string;
  status: "ativo" | "pausado";
  ultimaMensagem: { conteudo: string; enviadaEm: string } | null;
  janela24hExpiraEm: string | null;
}

async function listarResumos(tx: Tx, clinicaId: string): Promise<ResumoConversa[]> {
  const todosLeads = await tx
    .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone, agentePausado: leads.agentePausado })
    .from(leads)
    .where(eq(leads.clinicaId, clinicaId));

  const ultimasGeral = await tx.execute<LinhaUltimaMensagem>(sql`
    SELECT DISTINCT ON (lead_id) lead_id, conteudo, created_at
    FROM conversas
    WHERE clinica_id = ${clinicaId}
    ORDER BY lead_id, created_at DESC
  `);

  const ultimasDoLead = await tx.execute<{ lead_id: string; created_at: Date }>(sql`
    SELECT DISTINCT ON (lead_id) lead_id, created_at
    FROM conversas
    WHERE clinica_id = ${clinicaId} AND papel = 'user'
    ORDER BY lead_id, created_at DESC
  `);

  const mapaUltimaGeral = new Map(ultimasGeral.rows.map((r) => [r.lead_id, r]));
  const mapaUltimaDoLead = new Map(ultimasDoLead.rows.map((r) => [r.lead_id, r]));

  return todosLeads
    .map((lead) => {
      const ultima = mapaUltimaGeral.get(lead.id);
      const ultimaDoLead = mapaUltimaDoLead.get(lead.id);
      return {
        resumo: {
          leadId: lead.id,
          nome: lead.nome,
          telefone: lead.telefone,
          status: (lead.agentePausado ? "pausado" : "ativo") as "ativo" | "pausado",
          ultimaMensagem: ultima
            ? { conteudo: ultima.conteudo, enviadaEm: ultima.created_at.toISOString() }
            : null,
          janela24hExpiraEm: ultimaDoLead
            ? new Date(ultimaDoLead.created_at.getTime() + JANELA_24H_MS).toISOString()
            : null,
        },
        ordenacao: ultima ? ultima.created_at.getTime() : 0,
      };
    })
    .sort((a, b) => b.ordenacao - a.ordenacao)
    .map((item) => item.resumo);
}

conversasRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const resumos = await withClinicaContext(req.clinicaId, (tx) => listarResumos(tx, req.clinicaId!));
    res.json(resumos);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Rodar o backend e checar a listagem manualmente**

Run: com o backend rodando (`pnpm --filter duplla-clinicas-server dev`), logar no painel (ou reusar um cookie de sessão de teste) e rodar:
`curl -b cookies.txt http://localhost:3333/painel/conversas`
Expected: array JSON com os leads reais já existentes no banco (reaproveitar os leads de teste do Cérebro do Agente), incluindo ao menos um lead sem nenhuma mensagem (criar um lead manual de teste primeiro, se nenhum existir, via `POST /painel/agendamentos` com `leadNovo`, ou diretamente via SQL) — confirmar que esse lead aparece com `ultimaMensagem: null` e `janela24hExpiraEm: null`, sem quebrar a rota.

- [ ] **Step 3: Adicionar o detalhe da conversa**

No mesmo arquivo, adicionar:
```ts
interface MensagemResposta {
  id: string;
  origem: "lead" | "agente" | "clinica";
  conteudo: string;
  enviadaEm: string;
}

async function buscarLead(
  tx: Tx,
  clinicaId: string,
  leadId: string,
): Promise<{ id: string; nome: string | null; telefone: string; agentePausado: boolean } | null> {
  const [linha] = await tx
    .select({ id: leads.id, nome: leads.nome, telefone: leads.telefone, agentePausado: leads.agentePausado })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));
  return linha ?? null;
}

async function buscarJanela24h(tx: Tx, clinicaId: string, leadId: string): Promise<string | null> {
  const [linha] = await tx
    .select({ createdAt: conversas.createdAt })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId), eq(conversas.papel, "user")))
    .orderBy(desc(conversas.createdAt))
    .limit(1);
  return linha ? new Date(linha.createdAt.getTime() + JANELA_24H_MS).toISOString() : null;
}

async function buscarMensagens(tx: Tx, clinicaId: string, leadId: string): Promise<MensagemResposta[]> {
  const linhas = await tx
    .select({
      id: conversas.id,
      papel: conversas.papel,
      conteudo: conversas.conteudo,
      enviadoPorHumano: conversas.enviadoPorHumano,
      createdAt: conversas.createdAt,
    })
    .from(conversas)
    .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
    .orderBy(asc(conversas.createdAt));

  return linhas.map((l) => ({
    id: l.id,
    origem: l.papel === "user" ? "lead" : l.enviadoPorHumano ? "clinica" : "agente",
    conteudo: l.conteudo,
    enviadaEm: l.createdAt.toISOString(),
  }));
}

conversasRouter.get("/:leadId", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;
    const { leadId } = req.params;

    const resultado = await withClinicaContext(clinicaId, async (tx) => {
      const lead = await buscarLead(tx, clinicaId, leadId);
      if (!lead) return null;
      const [janela24hExpiraEm, mensagens] = await Promise.all([
        buscarJanela24h(tx, clinicaId, leadId),
        buscarMensagens(tx, clinicaId, leadId),
      ]);
      return {
        lead: {
          id: lead.id,
          nome: lead.nome,
          telefone: lead.telefone,
          status: (lead.agentePausado ? "pausado" : "ativo") as "ativo" | "pausado",
          janela24hExpiraEm,
        },
        mensagens,
      };
    });

    if (!resultado) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }

    res.json(resultado);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 4: Verificar o detalhe manualmente**

Run: `curl -b cookies.txt http://localhost:3333/painel/conversas/<leadId-real-com-mensagens>`
Expected: `mensagens` em ordem cronológica, com `origem` correta (confirmar pelo menos uma mensagem `"lead"` e uma `"agente"` nos dados de teste já existentes do Cérebro do Agente). Rodar também com um `leadId` de outra clínica (ou um UUID aleatório) e confirmar `404`.

- [ ] **Step 5: Adicionar pausar/retomar**

```ts
async function definirPausa(
  clinicaId: string,
  leadId: string,
  agentePausado: boolean,
): Promise<string | null> {
  const [atualizado] = await withClinicaContext(clinicaId, (tx) =>
    tx
      .update(leads)
      .set({ agentePausado })
      .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)))
      .returning({ id: leads.id }),
  );
  return atualizado?.id ?? null;
}

conversasRouter.post("/:leadId/pausar", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const id = await definirPausa(req.clinicaId, req.params.leadId, true);
    if (!id) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }
    res.json({ id });
  } catch (err) {
    next(err);
  }
});

conversasRouter.post("/:leadId/retomar", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const id = await definirPausa(req.clinicaId, req.params.leadId, false);
    if (!id) {
      res.status(404).json({ error: "Lead não encontrado" });
      return;
    }
    res.json({ id });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 6: Adicionar o envio manual de mensagem**

```ts
conversasRouter.post("/:leadId/mensagens", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;
    const { leadId } = req.params;
    const { texto } = req.body ?? {};

    if (typeof texto !== "string" || !texto.trim()) {
      res.status(400).json({ error: "Campo 'texto' é obrigatório" });
      return;
    }

    type Validacao =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "ok"; telefone: string };

    const validacao = await withClinicaContext(clinicaId, async (tx): Promise<Validacao> => {
      const lead = await buscarLead(tx, clinicaId, leadId);
      if (!lead) return { tipo: "erro", status: 404, corpo: { error: "Lead não encontrado" } };

      if (!lead.agentePausado) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "O agente precisa estar pausado para enviar uma mensagem manual" },
        };
      }

      const janela24hExpiraEm = await buscarJanela24h(tx, clinicaId, leadId);
      if (!janela24hExpiraEm || new Date(janela24hExpiraEm).getTime() <= Date.now()) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "A janela de 24 horas para responder esse paciente expirou" },
        };
      }

      return { tipo: "ok", telefone: lead.telefone };
    });

    if (validacao.tipo === "erro") {
      res.status(validacao.status).json(validacao.corpo);
      return;
    }

    try {
      await enviarMensagemWhatsapp(clinicaId, validacao.telefone, texto.trim(), true);
    } catch (erroEnvio) {
      if (erroEnvio instanceof WhatsappEnvioError) {
        res.status(502).json({ error: erroEnvio.message });
        return;
      }
      throw erroEnvio;
    }

    const [ultima] = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({ id: conversas.id })
        .from(conversas)
        .where(and(eq(conversas.clinicaId, clinicaId), eq(conversas.leadId, leadId)))
        .orderBy(desc(conversas.createdAt))
        .limit(1),
    );

    res.status(201).json({ id: ultima.id });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 7: Registrar a rota em `server/src/index.ts`**

Adicionar o import e o `app.use`, seguindo a ordem alfabética já usada:
```ts
import { conversasRouter } from "./routes/conversas.js";
// ...
app.use("/painel/conversas", conversasRouter);
```

- [ ] **Step 8: Typecheck**

Run: `pnpm --filter duplla-clinicas-server typecheck`
Expected: sem erros.

- [ ] **Step 9: Verificação manual completa (Review Focus)**

Com o backend rodando e um lead de teste pausado (reaproveitar o fluxo do Cérebro do Agente: escalar uma conversa real via WhatsApp, ou pausar manualmente via `POST /painel/conversas/:leadId/pausar`):
- `POST /painel/conversas/:leadId/mensagens` com `{"texto":"teste"}` **antes** de pausar → confirmar `409`.
- Pausar, repetir o POST → confirmar `201` e que a mensagem chega de verdade no WhatsApp (celular) e aparece em `GET /painel/conversas/:leadId` com `origem: "clinica"`.
- Forçar a janela expirada: `docker exec duplla-clinicas-postgres-1 psql -U duplla -d duplla_clinicas -c "UPDATE conversas SET created_at = now() - interval '25 hours' WHERE lead_id = '<leadId>' AND papel = 'user'"` e repetir o POST → confirmar `409` com a mensagem de janela expirada.
- Repetir `GET /painel/conversas/:leadId` com o `leadId` de um lead de **outra** clínica (ou um UUID aleatório) → confirmar `404` em todas as 4 rotas.

- [ ] **Step 10: Commit**

```bash
git add server/src/routes/conversas.ts server/src/index.ts
git commit -m "feat: adicionar rotas de conversas (listagem, detalhe, pausar/retomar, envio manual)"
```

---

### Task 4: Cliente de API real no painel

**Files:**
- Create: `painel/src/lib/api/conversas.ts`

**Interfaces:**
- Consumes: os formatos JSON exatos definidos na Task 3 (`GET /painel/conversas`, `GET /painel/conversas/:leadId`, `POST .../pausar`, `POST .../retomar`, `POST .../mensagens`).
- Produces: tipos `ConversaStatus`, `OrigemMensagem`, `Mensagem`, `ConversaResumo`, `ConversaDetalhe` e funções `listarConversas()`, `buscarConversa(leadId)`, `pausarAgente(leadId)`, `retomarAgente(leadId)`, `enviarMensagemManual(leadId, texto)` — consumidos pelas Tasks 5 e 6.

- [ ] **Step 1: Criar `painel/src/lib/api/conversas.ts`**

Seguir exatamente o padrão de `painel/src/lib/api/configuracoes.ts` (função `tratarResposta<T>` compartilhada pelo mesmo arquivo, prefixo `/api/painel/...`):
```ts
import { SessaoExpiradaError } from "./sessao";

export type ConversaStatus = "ativo" | "pausado";
export type OrigemMensagem = "lead" | "agente" | "clinica";

export interface Mensagem {
  id: string;
  origem: OrigemMensagem;
  conteudo: string;
  enviadaEm: string;
}

export interface ConversaResumo {
  leadId: string;
  nome: string | null;
  telefone: string;
  status: ConversaStatus;
  ultimaMensagem: { conteudo: string; enviadaEm: string } | null;
  janela24hExpiraEm: string | null;
}

export interface ConversaDetalhe {
  lead: {
    id: string;
    nome: string | null;
    telefone: string;
    status: ConversaStatus;
    janela24hExpiraEm: string | null;
  };
  mensagens: Mensagem[];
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

export async function listarConversas(): Promise<ConversaResumo[]> {
  const resposta = await fetch("/api/painel/conversas");
  return tratarResposta<ConversaResumo[]>(resposta, "Não foi possível carregar as conversas");
}

export async function buscarConversa(leadId: string): Promise<ConversaDetalhe> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}`);
  return tratarResposta<ConversaDetalhe>(resposta, "Não foi possível carregar a conversa");
}

export async function pausarAgente(leadId: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/pausar`, { method: "POST" });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível pausar o agente");
}

export async function retomarAgente(leadId: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/retomar`, { method: "POST" });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível retomar o agente");
}

export async function enviarMensagemManual(leadId: string, texto: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/conversas/${leadId}/mensagens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texto }),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível enviar a mensagem");
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter painel typecheck`
Expected: sem erros (o arquivo novo ainda não é consumido por nenhum componente — isso é normal, as Tasks 5 e 6 passam a usá-lo e só então os mocks antigos são removidos).

- [ ] **Step 3: Commit**

```bash
git add painel/src/lib/api/conversas.ts
git commit -m "feat: adicionar cliente de API real para conversas"
```

---

### Task 5: Conectar o painel (tela de Conversas e card do Dashboard) a dados reais

`status-badge.tsx` é usado tanto pela tela de Conversas quanto pelo card
"Destaque" do Dashboard — por isso as duas telas entram na mesma task:
mudar o tipo de status que ele aceita quebraria a outra tela se elas
fossem feitas em tasks separadas, deixando o typecheck vermelho no meio
do caminho.

**Files:**
- Modify: `painel/src/components/conversas/conversas-view.tsx`
- Modify: `painel/src/components/conversas/conversa-list.tsx`
- Modify: `painel/src/components/conversas/conversa-detail.tsx`
- Modify: `painel/src/components/conversas/status-badge.tsx`
- Modify: `painel/src/components/dashboard/conversas-destaque-card.tsx`
- Delete: `painel/src/lib/mock-data/conversas.ts`
- Delete: `painel/src/lib/mock-data/conversas-destaque.ts`

**Interfaces:**
- Consumes: `ConversaStatus`, `ConversaResumo`, `ConversaDetalhe`, `Mensagem`, `listarConversas`, `buscarConversa`, `pausarAgente`, `retomarAgente`, `enviarMensagemManual` de `@/lib/api/conversas` (Task 4).

- [ ] **Step 1: Atualizar `status-badge.tsx` para os 2 status reais**

```ts
import { cn } from "@/lib/utils";
import type { ConversaStatus } from "@/lib/api/conversas";

const STATUS_LABEL: Record<ConversaStatus, string> = {
  ativo: "Ativo",
  pausado: "Pausado",
};

const STATUS_CLASSNAME: Record<ConversaStatus, string> = {
  ativo: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  pausado: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
};

export function StatusBadge({ status }: { status: ConversaStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_CLASSNAME[status],
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
```

- [ ] **Step 2: Atualizar `conversa-list.tsx` para usar `ConversaResumo`**

Trocar o import `import type { Conversa } from "@/lib/mock-data/conversas";` por
`import type { ConversaResumo } from "@/lib/api/conversas";`, trocar toda ocorrência do tipo `Conversa` por `ConversaResumo`, e adaptar os campos:
- `conversa.leadNome` → `conversa.nome ?? conversa.telefone` (lead sem nome cadastrado mostra o telefone).
- `conversa.leadTelefone` continua existindo como `conversa.telefone`.
- `conversa.mensagens[conversa.mensagens.length - 1]` → `conversa.ultimaMensagem` (já vem pronto da API, sem precisar pegar o último item de um array).
- `conversa.id` (usado como key e no comparador de seleção) → `conversa.leadId`.
- O filtro de busca por nome continua, mas comparando com `(conversa.nome ?? "").toLowerCase()`.

- [ ] **Step 3: Atualizar `conversa-detail.tsx` para o novo modelo e a janela expirada**

Trocar o import de `Conversa` por `ConversaDetalhe`/`Mensagem` de `@/lib/api/conversas`. A prop `conversa` passa a ser `{ lead: ConversaDetalhe["lead"]; mensagens: Mensagem[] }` (ou receber `ConversaDetalhe` inteiro e desestruturar internamente — usar `conversa.lead` e `conversa.mensagens` em vez de `conversa.leadNome`/`conversa.mensagens` direto).

Adicionar o cálculo de janela expirada:
```ts
const janelaExpirada =
  !conversa.lead.janela24hExpiraEm || new Date(conversa.lead.janela24hExpiraEm).getTime() <= Date.now();
```

No `Textarea`, o `disabled` passa a ser `!pausado || janelaExpirada`, e o `placeholder`:
```ts
placeholder={
  !pausado
    ? "Pause o agente para responder manualmente"
    : janelaExpirada
      ? "A janela de 24h para responder esse paciente expirou"
      : "Digite sua resposta..."
}
```
O botão "Enviar" mantém `disabled={!pausado || !rascunho.trim()}` mas adiciona `|| janelaExpirada`.

- [ ] **Step 4: Reescrever `conversas-view.tsx` com polling e chamadas reais**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ConversaList } from "./conversa-list";
import { ConversaDetail } from "./conversa-detail";
import {
  listarConversas,
  buscarConversa,
  pausarAgente,
  retomarAgente,
  enviarMensagemManual,
  type ConversaResumo,
  type ConversaDetalhe,
} from "@/lib/api/conversas";

const INTERVALO_LISTA_MS = 15_000;
const INTERVALO_DETALHE_MS = 5_000;

export function ConversasView() {
  const [conversas, setConversas] = useState<ConversaResumo[] | null>(null);
  const [selecionadaId, setSelecionadaId] = useState("");
  const [detalhe, setDetalhe] = useState<ConversaDetalhe | null>(null);

  const recarregarLista = useCallback(async () => {
    try {
      setConversas(await listarConversas());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar as conversas");
    }
  }, []);

  const recarregarDetalhe = useCallback(async (leadId: string) => {
    try {
      setDetalhe(await buscarConversa(leadId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar a conversa");
    }
  }, []);

  useEffect(() => {
    recarregarLista();
    const intervalo = setInterval(recarregarLista, INTERVALO_LISTA_MS);
    return () => clearInterval(intervalo);
  }, [recarregarLista]);

  useEffect(() => {
    if (!selecionadaId) {
      setDetalhe(null);
      return;
    }
    recarregarDetalhe(selecionadaId);
    const intervalo = setInterval(() => recarregarDetalhe(selecionadaId), INTERVALO_DETALHE_MS);
    return () => clearInterval(intervalo);
  }, [selecionadaId, recarregarDetalhe]);

  async function handleTogglePausado() {
    if (!detalhe) return;
    try {
      if (detalhe.lead.status === "pausado") {
        await retomarAgente(selecionadaId);
      } else {
        await pausarAgente(selecionadaId);
      }
      await Promise.all([recarregarDetalhe(selecionadaId), recarregarLista()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar o status do agente");
    }
  }

  async function handleEnviarMensagem(texto: string) {
    try {
      await enviarMensagemManual(selecionadaId, texto);
      await Promise.all([recarregarDetalhe(selecionadaId), recarregarLista()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a mensagem");
    }
  }

  if (!conversas) {
    return (
      <div className="flex h-[calc(100vh-8rem)] items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando conversas...
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] overflow-hidden rounded-lg border bg-background">
      <div className={cn("w-full shrink-0 md:w-80", selecionadaId && "hidden md:block")}>
        <ConversaList
          conversas={conversas}
          selecionadaId={selecionadaId}
          onSelecionar={setSelecionadaId}
        />
      </div>
      <div className={cn("w-full flex-1", !selecionadaId && "hidden md:flex")}>
        {detalhe ? (
          <ConversaDetail
            conversa={detalhe}
            onTogglePausado={handleTogglePausado}
            onEnviarMensagem={handleEnviarMensagem}
            onVoltar={() => setSelecionadaId("")}
          />
        ) : (
          <div className="hidden flex-1 items-center justify-center text-sm text-muted-foreground md:flex">
            Selecione uma conversa
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Trocar a fonte de dados do card "Destaque" do Dashboard**

Em `painel/src/components/dashboard/conversas-destaque-card.tsx`, trocar
`import { getConversasDestaqueDashboard } from "@/lib/mock-data/conversas-destaque";` e `import type { Conversa } from "@/lib/mock-data/conversas";` por
`import { listarConversas, type ConversaResumo } from "@/lib/api/conversas";`.

Trocar o `useEffect`:
```tsx
useEffect(() => {
  listarConversas()
    .then((resumos) => setConversas(resumos.filter((r) => r.status === "pausado").slice(0, 5)))
    .catch(() => setConversas([]));
}, []);
```
(mostra até 5 conversas pausadas — as que mais precisam de atenção humana — em vez do recorte arbitrário do mock).

Atualizar o tipo do state de `Conversa[] | null` para `ConversaResumo[] | null`, e os acessos de campo dentro do JSX:
- `conversa.leadNome` → `conversa.nome ?? conversa.telefone`
- `conversa.mensagens[conversa.mensagens.length - 1]` → `conversa.ultimaMensagem`
- `conversa.id` (key) → `conversa.leadId`

- [ ] **Step 6: Apagar os mocks, agora que nada mais os importa**

```bash
git rm painel/src/lib/mock-data/conversas.ts painel/src/lib/mock-data/conversas-destaque.ts
```

- [ ] **Step 7: Typecheck e build**

Run: `pnpm --filter painel typecheck` (ou `pnpm --filter painel build`, o que o `package.json` do painel expuser).
Expected: sem erros — confirma que nenhuma referência aos mocks apagados sobrou em nenhum lugar do projeto.

- [ ] **Step 8: Verificação manual completa**

Com backend e painel rodando: abrir `/conversas`, confirmar que a lista real aparece (reaproveitando os leads de teste já existentes), abrir uma conversa pausada e confirmar que o botão mostra "Retomar agente", mandar uma mensagem manual pelo campo de texto e confirmar que ela chega de verdade no WhatsApp. Forçar a janela 24h expirada no banco (mesmo comando do Step 9 da Task 3) e confirmar visualmente que o campo fica desabilitado com o aviso. Depois, abrir o Dashboard e confirmar que o card "Destaque" mostra as mesmas conversas pausadas, e que "Ver todas as conversas" leva pra tela já conectada.

- [ ] **Step 9: Commit**

```bash
git add painel/src/components/conversas painel/src/components/dashboard/conversas-destaque-card.tsx
git commit -m "feat: conectar painel (conversas e dashboard) a dados reais, removendo os mocks"
```
