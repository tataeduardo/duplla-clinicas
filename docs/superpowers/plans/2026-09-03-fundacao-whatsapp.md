# Fundação WhatsApp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar de verdade a clínica ao WhatsApp Business: credenciais por clínica, recebimento real de mensagens (validado, roteado, salvo), e envio real de mensagem (usado por um botão de teste de conexão). Sem IA ainda — isso é o próximo sub-projeto.

**Architecture:** `clinicas` ganha credenciais próprias do WhatsApp (write-only). `POST /webhook` passa a validar a assinatura da Meta, identificar a clínica pelo `phone_number_id`, e salvar a mensagem recebida em `conversas` (criando o lead se necessário). Uma nova rota `POST /painel/clinica/whatsapp-teste` envia uma mensagem real via Cloud API, reaproveitando a mesma lógica de achar/criar lead. O painel ganha uma seção de configuração da conexão em Configurações.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS), Next.js App Router (client components), TypeScript, WhatsApp Cloud API (Meta).

**Spec:** `docs/superpowers/specs/2026-09-03-fundacao-whatsapp-design.md`

## Global Constraints

- `whatsappAccessToken` nunca é retornado por `GET /painel/clinica` — mesmo tratamento de `passwordHash`. A resposta expõe só `whatsappPhoneNumberId` e um booleano computado `whatsappConfigurado`.
- `POST /webhook` só processa a requisição se a assinatura `X-Hub-Signature-256` bater com HMAC-SHA256 usando `WHATSAPP_APP_SECRET` — sem isso, `401` e nada é processado.
- A busca da clínica pelo `phone_number_id` recebido no webhook roda **fora** de `withClinicaContext` (a clínica ainda não é conhecida nesse ponto — mesmo padrão já usado no login de `auth.ts`, que busca por e-mail antes de autenticar).
- Reentrega do mesmo `wamid` pela Meta nunca duplica a mensagem em `conversas` (índice único em `whatsapp_message_id`, violação tratada como sucesso silencioso).
- Só mensagens do tipo `text` são processadas; outros tipos são ignorados sem erro.
- **Este ciclo não tem credenciais reais da Meta configuradas.** A verificação de recebimento (`POST /webhook`) é inteiramente testável localmente (assinatura própria, payload sintético). A verificação de envio (`enviarMensagemWhatsapp`/`/whatsapp-teste`) só pode ser testada localmente até o ponto de confirmar que o tratamento de erro funciona (credenciais inválidas/dummy) — o teste de ponta a ponta com mensagem realmente entregue no WhatsApp acontece depois, guiado, quando as credenciais reais estiverem configuradas.
- Toda query/mutação dentro de uma clínica já identificada roda dentro de `withClinicaContext`. Resposta HTTP das rotas de escrita só é enviada DEPOIS que a transação resolve.
- Sem testes automatizados — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual real (dentro do que é possível sem credenciais reais da Meta).

---

### Task 1: Schema e migration

**Files:**
- Modify: `server/src/db/schema.ts`
- Create: `db/migrations/0007_whatsapp_fundacao.sql`

**Interfaces:**
- Produces: `clinicas.whatsappPhoneNumberId`, `clinicas.whatsappAccessToken`, `conversas.whatsappMessageId` (colunas Drizzle novas), consumidas pelas Tasks 2, 3 e 4.

**Conteúdo atual das tabelas `clinicas` e `conversas` em `server/src/db/schema.ts` (para referência do diff — só essas duas tabelas mudam, o resto do arquivo fica igual):**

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

```ts
export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  papel: text("papel").notNull(),
  conteudo: text("conteudo").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 1: Atualizar a tabela `clinicas` em `server/src/db/schema.ts`**

Substituir o bloco de `clinicas` acima por (adiciona dois campos novos, entre `servicosPrestados` e `ativo`):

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
  whatsappPhoneNumberId: text("whatsapp_phone_number_id"),
  whatsappAccessToken: text("whatsapp_access_token"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 2: Atualizar a tabela `conversas` em `server/src/db/schema.ts`**

Substituir o bloco de `conversas` acima por (adiciona `whatsappMessageId`, entre `conteudo` e `createdAt`):

```ts
export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  papel: text("papel").notNull(),
  conteudo: text("conteudo").notNull(),
  whatsappMessageId: text("whatsapp_message_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

Nenhuma outra tabela do arquivo muda.

- [ ] **Step 3: Criar `db/migrations/0007_whatsapp_fundacao.sql` com o conteúdo completo abaixo**

```sql
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id TEXT;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_access_token TEXT;

ALTER TABLE conversas ADD COLUMN IF NOT EXISTS whatsapp_message_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversas_whatsapp_message_id
    ON conversas(whatsapp_message_id) WHERE whatsapp_message_id IS NOT NULL;
```

- [ ] **Step 4: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 5: Aplicar a migration contra o banco local**

Run: `cd server && pnpm migrate` (ou `npx tsx src/db/migrate.ts` se o wrapper `pnpm` não mostrar saída)
Expected: saída mostra `apply 0007_whatsapp_fundacao.sql` (as migrations anteriores aparecem como `skip ... (already applied)`). Se o Postgres local não estiver rodando, suba com `docker compose up -d` antes.

- [ ] **Step 6: Commit**

```bash
git add server/src/db/schema.ts db/migrations/0007_whatsapp_fundacao.sql
git commit -m "feat: adicionar credenciais whatsapp em clinicas e whatsapp_message_id em conversas"
```

---

### Task 2: Biblioteca de integração com o WhatsApp

**Files:**
- Create: `server/src/lib/whatsapp.ts`
- Modify: `server/.env.example`

**Interfaces:**
- Consumes: `clinicas`, `conversas`, `leads` de `../db/schema.js`; `type Tx`, `withClinicaContext` de `../db/tenant-context.js`.
- Produces: `verificarAssinaturaWebhook(corpoRaw: Buffer, assinatura: string | undefined): boolean`; `encontrarOuCriarLead(tx: Tx, clinicaId: string, telefone: string): Promise<string>`; `enviarMensagemWhatsapp(clinicaId: string, telefone: string, texto: string): Promise<void>`; `class WhatsappEnvioError extends Error`. Consumidas pelas Tasks 3 e 4.

**Conteúdo atual de `server/.env.example` (para referência do diff):**

```
DATABASE_URL=postgres://duplla:change_me@localhost:5432/duplla_clinicas
APP_DATABASE_URL=postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
JWT_SECRET=troque_por_um_valor_aleatorio_longo
PORT=3333
```

- [ ] **Step 1: Criar `server/src/lib/whatsapp.ts` com o conteúdo completo abaixo**

```ts
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { clinicas, conversas, leads } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";

const WHATSAPP_API_VERSION = "v21.0";

export function verificarAssinaturaWebhook(
  corpoRaw: Buffer,
  assinatura: string | undefined,
): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret || !assinatura) return false;

  const assinaturaEsperada =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(corpoRaw).digest("hex");

  const bufferRecebido = Buffer.from(assinatura);
  const bufferEsperado = Buffer.from(assinaturaEsperada);

  if (bufferRecebido.length !== bufferEsperado.length) return false;

  return crypto.timingSafeEqual(bufferRecebido, bufferEsperado);
}

export async function encontrarOuCriarLead(
  tx: Tx,
  clinicaId: string,
  telefone: string,
): Promise<string> {
  const [leadExistente] = await tx
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.clinicaId, clinicaId), eq(leads.telefone, telefone)));

  if (leadExistente) return leadExistente.id;

  const [leadCriado] = await tx
    .insert(leads)
    .values({ clinicaId, telefone, origem: "whatsapp" })
    .returning({ id: leads.id });

  return leadCriado.id;
}

export class WhatsappEnvioError extends Error {}

function extrairMensagemErroMeta(corpo: unknown): string | null {
  if (
    corpo &&
    typeof corpo === "object" &&
    "error" in corpo &&
    corpo.error &&
    typeof corpo.error === "object" &&
    "message" in corpo.error &&
    typeof (corpo.error as Record<string, unknown>).message === "string"
  ) {
    return (corpo.error as Record<string, unknown>).message as string;
  }
  return null;
}

export async function enviarMensagemWhatsapp(
  clinicaId: string,
  telefone: string,
  texto: string,
): Promise<void> {
  await withClinicaContext(clinicaId, async (tx) => {
    const [clinica] = await tx
      .select({
        whatsappPhoneNumberId: clinicas.whatsappPhoneNumberId,
        whatsappAccessToken: clinicas.whatsappAccessToken,
      })
      .from(clinicas)
      .where(eq(clinicas.id, clinicaId));

    if (!clinica?.whatsappPhoneNumberId || !clinica.whatsappAccessToken) {
      throw new WhatsappEnvioError("WhatsApp não está configurado para esta clínica");
    }

    const resposta = await fetch(
      `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${clinica.whatsappPhoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${clinica.whatsappAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: telefone,
          type: "text",
          text: { body: texto },
        }),
      },
    );

    if (!resposta.ok) {
      const corpo: unknown = await resposta.json().catch(() => null);
      const mensagemMeta = extrairMensagemErroMeta(corpo);
      throw new WhatsappEnvioError(
        mensagemMeta ?? `Falha ao enviar mensagem (status ${resposta.status})`,
      );
    }

    const leadId = await encontrarOuCriarLead(tx, clinicaId, telefone);

    await tx.insert(conversas).values({
      clinicaId,
      leadId,
      papel: "assistant",
      conteudo: texto,
    });
  });
}
```

Note: `enviarMensagemWhatsapp` sempre acha/cria um lead pelo telefone antes de salvar a conversa — inclusive quando chamada pelo botão de teste (Task 4), o que faz o número de teste virar um lead de verdade da clínica. Isso é intencional: uma mensagem real foi enviada por aquele canal, então faz sentido rastrear como lead, e evita duplicar a lógica de achar/criar lead entre o fluxo de teste e o fluxo real de resposta (que existirá no próximo sub-projeto).

- [ ] **Step 2: Atualizar `server/.env.example`**

Trocar a linha `WHATSAPP_TOKEN=` (obsoleta — os tokens agora são por clínica, guardados no banco, não mais um valor único global) por `WHATSAPP_APP_SECRET=`. O arquivo final deve ficar:

```
DATABASE_URL=postgres://duplla:change_me@localhost:5432/duplla_clinicas
APP_DATABASE_URL=postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_APP_SECRET=
WHATSAPP_VERIFY_TOKEN=
JWT_SECRET=troque_por_um_valor_aleatorio_longo
PORT=3333
```

No seu `server/.env` local (não commitado), adicione um `WHATSAPP_APP_SECRET` com qualquer valor aleatório (ex.: `openssl rand -hex 32` ou equivalente) — vai ser necessário pra testar a Task 3 localmente, já que ainda não há um App Secret real da Meta configurado.

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/lib/whatsapp.ts server/.env.example
git commit -m "feat: adicionar biblioteca de integracao com whatsapp (assinatura, envio, lead)"
```

---

### Task 3: Recebimento real de mensagens no webhook

**Files:**
- Modify: `server/src/routes/webhook.ts`

**Interfaces:**
- Consumes: `encontrarOuCriarLead`, `verificarAssinaturaWebhook` de `../lib/whatsapp.js` (Task 2); `clinicas`, `conversas` de `../db/schema.js`; `db` de `../db/client.js`; `withClinicaContext` de `../db/tenant-context.js`.
- Produces: `POST /webhook` agora valida assinatura, roteia por `phone_number_id`, salva mensagens de texto em `conversas` com deduplicação por `whatsappMessageId`.

**Conteúdo atual de `server/src/routes/webhook.ts` (para referência do diff):**

```ts
import { Router } from "express";

export const webhookRouter = Router();

webhookRouter.get("/", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    res.status(200).send(challenge);
    return;
  }

  res.sendStatus(403);
});

webhookRouter.post("/", (req, res) => {
  console.log("mensagem recebida:", JSON.stringify(req.body));
  res.sendStatus(200);
});
```

- [ ] **Step 1: Substituir `server/src/routes/webhook.ts` pelo conteúdo completo abaixo**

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
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    res.status(200).send(challenge);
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
          .where(eq(clinicas.whatsappPhoneNumberId, phoneNumberId));

        if (!clinica) continue;

        for (const mensagem of mensagens) {
          if (mensagem.type !== "text" || !mensagem.text) continue;

          const texto = mensagem.text.body;

          try {
            await withClinicaContext(clinica.id, async (tx) => {
              const leadId = await encontrarOuCriarLead(tx, clinica.id, mensagem.from);

              await tx.insert(conversas).values({
                clinicaId: clinica.id,
                leadId,
                papel: "user",
                conteudo: texto,
                whatsappMessageId: mensagem.id,
              });
            });
          } catch (err) {
            if ((err as { code?: string }).code !== CODIGO_VIOLACAO_UNICA) {
              throw err;
            }
          }
        }
      }
    }

    res.sendStatus(200);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Verificação manual real contra o Postgres local (sem depender da Meta)**

Com o backend rodando (`cd server && npx tsx watch src/index.ts`, porta 3333) e um `WHATSAPP_APP_SECRET` de teste no `server/.env`:

1. Configure `whatsappPhoneNumberId` na clínica de dev diretamente no banco (via `psql` ou um `UPDATE clinicas SET whatsapp_phone_number_id = '123456' WHERE email = 'dona@clinicasorriso.com.br';`), já que a Task 4 ainda não existe.
2. Monte um payload no formato da Meta, ex.:
   ```json
   {
     "entry": [{
       "changes": [{
         "value": {
           "metadata": { "phone_number_id": "123456" },
           "messages": [{ "id": "wamid.teste1", "from": "5511999998888", "type": "text", "text": { "body": "Olá, gostaria de agendar uma consulta" } }]
         }
       }]
     }]
   }
   ```
3. Calcule a assinatura HMAC-SHA256 do corpo (JSON serializado) usando o `WHATSAPP_APP_SECRET` do seu `.env` (em Node: `crypto.createHmac("sha256", segredo).update(corpoJson).digest("hex")`, prefixado com `sha256=`).
4. `POST` esse corpo para `http://localhost:3333/webhook` com o header `X-Hub-Signature-256: sha256=<assinatura calculada>` — confirme `200` e que uma linha nova apareceu em `conversas` (e um lead novo com telefone `5511999998888`, se não existia).
5. Reenvie o MESMO payload (mesmo `wamid.teste1`) — confirme `200` de novo, mas SEM uma segunda linha em `conversas` (deduplicado).
6. Envie com um `phone_number_id` desconhecido (ex.: `"999999"`) — confirme `200` e nada salvo.
7. Envie sem o header de assinatura, ou com uma assinatura errada — confirme `401`.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/webhook.ts
git commit -m "feat: validar assinatura, rotear por clinica e salvar mensagens recebidas do whatsapp"
```

---

### Task 4: Configuração de credenciais e envio de teste

**Files:**
- Modify: `server/src/routes/clinica.ts`

**Interfaces:**
- Consumes: `enviarMensagemWhatsapp`, `WhatsappEnvioError` de `../lib/whatsapp.js` (Task 2).
- Produces: `GET /painel/clinica` inclui `whatsappPhoneNumberId`/`whatsappConfigurado` (nunca o token); `PATCH /painel/clinica` aceita `whatsappPhoneNumberId`/`whatsappAccessToken` opcionais (aceitam `null` pra desconectar); nova rota `POST /painel/clinica/whatsapp-teste`. Consumida pela Task 5.

**Conteúdo atual de `server/src/routes/clinica.ts` (para referência do diff — arquivo inteiro):**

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

- [ ] **Step 1: Substituir `server/src/routes/clinica.ts` pelo conteúdo completo abaixo**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { clinicas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { enviarMensagemWhatsapp, WhatsappEnvioError } from "../lib/whatsapp.js";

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
          whatsappPhoneNumberId: clinicas.whatsappPhoneNumberId,
          whatsappAccessToken: clinicas.whatsappAccessToken,
        })
        .from(clinicas)
        .where(eq(clinicas.id, clinicaId));

      return linha ?? null;
    });

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    const { whatsappAccessToken, ...clinicaSemToken } = clinica;

    res.json({
      ...clinicaSemToken,
      whatsappConfigurado: Boolean(clinica.whatsappPhoneNumberId) && Boolean(whatsappAccessToken),
    });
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
      whatsappPhoneNumberId,
      whatsappAccessToken,
    } = req.body ?? {};

    const atualizacoes: Partial<{
      nome: string;
      tipo: TipoClinica;
      promptCustomizado: string | null;
      horarioFuncionamento: BlocoHorario[];
      duracaoPadraoMinutos: number;
      antecedenciaMinimaHoras: number;
      servicosPrestados: string[];
      whatsappPhoneNumberId: string | null;
      whatsappAccessToken: string | null;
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

    if (whatsappPhoneNumberId !== undefined) {
      if (
        whatsappPhoneNumberId !== null &&
        (typeof whatsappPhoneNumberId !== "string" || !whatsappPhoneNumberId.trim())
      ) {
        res.status(400).json({ error: "Campo 'whatsappPhoneNumberId' inválido" });
        return;
      }
      atualizacoes.whatsappPhoneNumberId = whatsappPhoneNumberId;
    }

    if (whatsappAccessToken !== undefined) {
      if (
        whatsappAccessToken !== null &&
        (typeof whatsappAccessToken !== "string" || !whatsappAccessToken.trim())
      ) {
        res.status(400).json({ error: "Campo 'whatsappAccessToken' inválido" });
        return;
      }
      atualizacoes.whatsappAccessToken = whatsappAccessToken;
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

clinicaRouter.post("/whatsapp-teste", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { telefone } = req.body ?? {};

    if (typeof telefone !== "string" || !telefone.trim()) {
      res.status(400).json({ error: "Campo 'telefone' é obrigatório" });
      return;
    }

    try {
      await enviarMensagemWhatsapp(
        clinicaId,
        telefone.trim(),
        "Conexão com o WhatsApp configurada com sucesso ✅",
      );
    } catch (err) {
      if (err instanceof WhatsappEnvioError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 2: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 3: Verificação manual real contra o Postgres local**

Com o backend rodando e login feito:
- `GET /painel/clinica` retorna `whatsappPhoneNumberId` e `whatsappConfigurado` (sem o token) — confirme que `whatsappConfigurado` é `false` numa clínica sem credenciais.
- `PATCH /painel/clinica` com `{ "whatsappPhoneNumberId": "123456", "whatsappAccessToken": "token-de-teste-invalido" }` retorna `200`, e um `GET` seguinte mostra `whatsappConfigurado: true` (sem nunca retornar o token).
- `POST /painel/clinica/whatsapp-teste` com `{ "telefone": "5511999998888" }` (usando o token inválido configurado acima) retorna `400` com uma mensagem de erro vinda da Meta (ou de falha de rede/DNS) — confirme que o erro é propagado de forma legível, não um `500` genérico. Esse é o comportamento esperado sem credenciais reais; o teste de envio bem-sucedido de verdade acontece depois, com credenciais reais.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/clinica.ts
git commit -m "feat: adicionar configuracao de credenciais whatsapp e rota de mensagem de teste"
```

---

### Task 5: Tela de conexão com WhatsApp em Configurações

**Files:**
- Modify: `painel/src/lib/api/configuracoes.ts`
- Modify: `painel/src/components/configuracoes/configuracoes-view.tsx`

**Interfaces:**
- Consumes: nada novo além do já existente.
- Produces: `ConfiguracoesClinica` ganha `whatsappPhoneNumberId`/`whatsappConfigurado`; `AtualizarConfiguracoesPayload` ganha `whatsappPhoneNumberId`/`whatsappAccessToken` opcionais; nova função `testarConexaoWhatsapp(telefone: string)`.

**Conteúdo atual de `painel/src/lib/api/configuracoes.ts` (para referência do diff):**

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

- [ ] **Step 1: Substituir `painel/src/lib/api/configuracoes.ts` pelo conteúdo completo abaixo**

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
  whatsappPhoneNumberId: string | null;
  whatsappConfigurado: boolean;
}

export interface AtualizarConfiguracoesPayload {
  nome?: string;
  tipo?: TipoClinica;
  promptCustomizado?: string | null;
  horarioFuncionamento?: HorarioDia[];
  duracaoPadraoMinutos?: number;
  antecedenciaMinimaHoras?: number;
  servicosPrestados?: string[];
  whatsappPhoneNumberId?: string | null;
  whatsappAccessToken?: string | null;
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

export async function testarConexaoWhatsapp(telefone: string): Promise<{ ok: true }> {
  const resposta = await fetch("/api/painel/clinica/whatsapp-teste", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ telefone }),
  });
  return tratarResposta<{ ok: true }>(resposta, "Não foi possível enviar a mensagem de teste");
}
```

- [ ] **Step 2: Editar `painel/src/components/configuracoes/configuracoes-view.tsx`**

Adicionar `testarConexaoWhatsapp` ao import de `@/lib/api/configuracoes`, trocando:

```ts
import {
  fetchConfiguracoes,
  salvarConfiguracoes,
  type HorarioDia,
  type TipoClinica,
} from "@/lib/api/configuracoes";
```

por:

```ts
import {
  fetchConfiguracoes,
  salvarConfiguracoes,
  testarConexaoWhatsapp,
  type HorarioDia,
  type TipoClinica,
} from "@/lib/api/configuracoes";
```

Adicionar quatro estados novos, logo depois de `servicosPrestadosTexto`:

```ts
const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState("");
const [whatsappAccessTokenInput, setWhatsappAccessTokenInput] = useState("");
const [whatsappConfigurado, setWhatsappConfigurado] = useState(false);
const [telefoneTeste, setTelefoneTeste] = useState("");
const [testando, setTestando] = useState(false);
```

Em `carregarConfiguracoes`, dentro do `.then((dados) => { ... })`, adicionar (antes de `setCarregando(false);`):

```ts
setWhatsappPhoneNumberId(dados.whatsappPhoneNumberId ?? "");
setWhatsappConfigurado(dados.whatsappConfigurado);
```

Em `handleSalvar`, trocar o objeto passado para `salvarConfiguracoes`:

```ts
      await salvarConfiguracoes({
        nome: nome.trim(),
        tipo,
        promptCustomizado: promptCustomizado.trim() || null,
        horarioFuncionamento,
        duracaoPadraoMinutos,
        antecedenciaMinimaHoras,
        servicosPrestados,
      });
```

por:

```ts
      await salvarConfiguracoes({
        nome: nome.trim(),
        tipo,
        promptCustomizado: promptCustomizado.trim() || null,
        horarioFuncionamento,
        duracaoPadraoMinutos,
        antecedenciaMinimaHoras,
        servicosPrestados,
        whatsappPhoneNumberId: whatsappPhoneNumberId.trim() || null,
        ...(whatsappAccessTokenInput.trim()
          ? { whatsappAccessToken: whatsappAccessTokenInput.trim() }
          : {}),
      });
      setWhatsappAccessTokenInput("");
```

(o `setWhatsappAccessTokenInput("")` limpa o campo depois de salvar — o token nunca é reexibido, então não faz sentido deixá-lo visível no input depois de enviado.)

Adicionar uma nova função, logo depois de `handleSalvar`:

```ts
  async function handleTestarConexao() {
    setTestando(true);
    try {
      await testarConexaoWhatsapp(telefoneTeste.trim());
      toast.success("Mensagem de teste enviada!");
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a mensagem de teste");
    } finally {
      setTestando(false);
    }
  }
```

Adicionar um novo `Card`, logo depois do `Card` "Dados da clínica" e antes do `Card` "Prompt do agente":

```tsx
      <Card>
        <CardHeader>
          <CardTitle>Conexão com WhatsApp</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-phone-id">ID do número de telefone (phone_number_id)</Label>
              <Input
                id="whatsapp-phone-id"
                value={whatsappPhoneNumberId}
                onChange={(event) => setWhatsappPhoneNumberId(event.target.value)}
                placeholder="Ex.: 123456789012345"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-token">Token de acesso</Label>
              <Input
                id="whatsapp-token"
                type="password"
                value={whatsappAccessTokenInput}
                onChange={(event) => setWhatsappAccessTokenInput(event.target.value)}
                placeholder={
                  whatsappConfigurado
                    ? "•••• configurado (deixe em branco para manter)"
                    : "Cole o token de acesso"
                }
              />
            </div>
          </div>
          <div className="space-y-2 border-t pt-4">
            <Label htmlFor="whatsapp-teste">Enviar mensagem de teste</Label>
            <div className="flex gap-2">
              <Input
                id="whatsapp-teste"
                value={telefoneTeste}
                onChange={(event) => setTelefoneTeste(event.target.value)}
                placeholder="Ex.: +5511999998888"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleTestarConexao}
                disabled={testando || !telefoneTeste.trim()}
              >
                {testando ? "Enviando..." : "Enviar teste"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
```

- [ ] **Step 3: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 4: Verificação manual real contra o Postgres local**

Com backend e painel rodando e login feito:
- Abrir Configurações, confirmar que o novo card "Conexão com WhatsApp" aparece logo após "Dados da clínica".
- Preencher `phone_number_id` e um token (qualquer valor, ainda sem credenciais reais), salvar, recarregar a página — confirmar que `phone_number_id` persistiu e o campo de token aparece vazio com o placeholder "•••• configurado" (nunca reexibe o valor salvo).
- Preencher "Enviar mensagem de teste" com um número e clicar — confirmar que aparece um toast de erro com a mensagem específica (já que ainda não há credenciais reais válidas), não uma mensagem genérica.

- [ ] **Step 5: Commit**

```bash
git add painel/src/lib/api/configuracoes.ts painel/src/components/configuracoes/configuracoes-view.tsx
git commit -m "feat: adicionar tela de conexao com whatsapp em configuracoes"
```

---

### Task 6: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre a fundação WhatsApp**

Adicionar, próximo às seções já existentes, o seguinte bloco:

```markdown
### Fundação WhatsApp

Cada clínica conecta seu próprio número do WhatsApp Business
(`whatsappPhoneNumberId`/`whatsappAccessToken`, configuráveis em
Configurações — o token nunca é reexibido depois de salvo).
`POST /webhook` valida a assinatura da Meta (`WHATSAPP_APP_SECRET`),
identifica a clínica pelo `phone_number_id` recebido, e salva
mensagens de texto em `conversas` (criando o lead se for a primeira
vez que aquele telefone escreve). Reentregas do mesmo `wamid` pela
Meta não duplicam a mensagem. Ainda não há resposta automática — isso
é o próximo sub-projeto ("Cérebro do agente"). Sem credenciais reais
da Meta configuradas ainda; o botão "Enviar mensagem de teste" em
Configurações serve para validar a conexão assim que houver.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar a Fundação WhatsApp

1. Com Postgres e backend rodando, e um `WHATSAPP_APP_SECRET` de teste
   no `server/.env`, simule um payload de mensagem da Meta (ver Task 3
   do plano `docs/superpowers/plans/2026-09-03-fundacao-whatsapp.md`
   para o formato exato) contra `POST /webhook`, com uma assinatura
   HMAC-SHA256 válida — confirme que a mensagem é salva em `conversas`
   e um lead é criado.
2. Reenvie o mesmo payload (mesmo `wamid`) — confirme que não duplica.
3. Envie com um `phone_number_id` desconhecido — confirme que é
   ignorado (`200`, nada salvo).
4. Envie sem assinatura válida — confirme `401`.
5. Em Configurações, preencha `phone_number_id`/token e confirme que
   persiste sem nunca reexibir o token depois de salvo.
6. Quando houver credenciais reais da Meta: use "Enviar mensagem de
   teste" e confirme que a mensagem chega no WhatsApp de verdade.
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add server/README.md
git commit -m "docs: documentar fundacao whatsapp e checklist de verificacao"
```
