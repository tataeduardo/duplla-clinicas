# Base de Conhecimento com Dados Reais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o array mockado em memória da tela de Base de Conhecimento por CRUD real contra Postgres (listar, criar, editar, excluir).

**Architecture:** Novo router `server/src/routes/base-conhecimento.ts` com as 4 rotas (GET/POST/PATCH/DELETE), todas autenticadas e rodando dentro de `withClinicaContext` (já existente desde o ciclo de RLS). No painel, um novo módulo `lib/api/base-conhecimento.ts` e o componente `BaseConhecimentoView` passam a buscar/mutar dados reais em vez de um `useState` local.

**Tech Stack:** Express, Drizzle ORM, PostgreSQL (RLS já ativo), Next.js App Router (client component), TypeScript.

**Spec:** `docs/superpowers/specs/2026-09-01-base-conhecimento-dados-reais-design.md`

## Global Constraints

- Todas as consultas/mutações filtradas por `clinica_id` da clínica logada (`req.clinicaId`, via `requireAuth`), rodando dentro de `withClinicaContext` — sem exceção, sem query direta via `db` global nas rotas novas.
- `DELETE /painel/base-conhecimento/:id` remove a linha de verdade (sem soft-delete — a tabela não tem coluna de status).
- Toda resposta HTTP das rotas de escrita (POST/PATCH/DELETE) só é enviada DEPOIS que a transação de `withClinicaContext` resolver (lição do ciclo de RLS: nunca chamar `res.json`/`res.status` de dentro do callback da transação — o callback retorna um valor, a resposta é enviada depois, fora do `await`).
- `titulo` e `conteudo` são obrigatórios (não vazios após `trim()`) tanto na criação quanto ao serem informados numa atualização parcial. `tags` é sempre normalizado para um array de strings não vazias (nunca `null`/`undefined` enviado ao banco).
- Sem testes automatizados neste projeto — verificação é `pnpm typecheck`/`pnpm build` nos dois projetos, mais checagem manual (Docker) deferida ao usuário.
- Nenhuma mudança de schema — `base_conhecimento` já existe com todas as colunas necessárias e RLS já ativo (incluindo grant de `DELETE` para a role `duplla_app`).

---

### Task 1: Rotas de Base de Conhecimento no backend

**Files:**
- Create: `server/src/routes/base-conhecimento.ts`
- Modify: `server/src/index.ts`

**Interfaces:**
- Consumes: `withClinicaContext` de `../db/tenant-context.js`; `baseConhecimento` de `../db/schema.js`; `requireAuth`.
- Produces: `baseConhecimentoRouter` (Express Router), montado em `/painel/base-conhecimento`:
  - `GET /` → `{ id, titulo, conteudo, tags }[]`
  - `POST /` → body `{ titulo, conteudo, tags }` → `{ id: string }` (201)
  - `PATCH /:id` → body parcial `{ titulo?, conteudo?, tags? }` → `{ id: string }`
  - `DELETE /:id` → `{ id: string }` (200) ou 404

  Consumido pela Task 2 (`fetchItensConhecimento`, `criarItemConhecimento`, `atualizarItemConhecimento`, `excluirItemConhecimento`).

**Conteúdo atual de `server/src/index.ts` (para referência do diff):**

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

- [ ] **Step 1: Criar `server/src/routes/base-conhecimento.ts` com o conteúdo completo abaixo**

```ts
import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { baseConhecimento } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const baseConhecimentoRouter = Router();

function normalizarTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
    .map((tag) => tag.trim());
}

baseConhecimentoRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({
          id: baseConhecimento.id,
          titulo: baseConhecimento.titulo,
          conteudo: baseConhecimento.conteudo,
          tags: baseConhecimento.tags,
        })
        .from(baseConhecimento)
        .where(eq(baseConhecimento.clinicaId, clinicaId))
        .orderBy(asc(baseConhecimento.titulo)),
    );

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { titulo, conteudo, tags } = req.body ?? {};

    if (typeof titulo !== "string" || !titulo.trim()) {
      res.status(400).json({ error: "Campo 'titulo' é obrigatório" });
      return;
    }

    if (typeof conteudo !== "string" || !conteudo.trim()) {
      res.status(400).json({ error: "Campo 'conteudo' é obrigatório" });
      return;
    }

    const tagsNormalizadas = normalizarTags(tags);

    const itemCriado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .insert(baseConhecimento)
        .values({
          clinicaId,
          titulo: titulo.trim(),
          conteudo: conteudo.trim(),
          tags: tagsNormalizadas,
        })
        .returning({ id: baseConhecimento.id });

      return linha;
    });

    res.status(201).json({ id: itemCriado.id });
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { titulo, conteudo, tags } = req.body ?? {};

    const atualizacoes: Partial<{ titulo: string; conteudo: string; tags: string[] }> = {};

    if (titulo !== undefined) {
      if (typeof titulo !== "string" || !titulo.trim()) {
        res.status(400).json({ error: "Campo 'titulo' inválido" });
        return;
      }
      atualizacoes.titulo = titulo.trim();
    }

    if (conteudo !== undefined) {
      if (typeof conteudo !== "string" || !conteudo.trim()) {
        res.status(400).json({ error: "Campo 'conteudo' inválido" });
        return;
      }
      atualizacoes.conteudo = conteudo.trim();
    }

    if (tags !== undefined) {
      atualizacoes.tags = normalizarTags(tags);
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const itemAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .update(baseConhecimento)
        .set(atualizacoes)
        .where(and(eq(baseConhecimento.id, id), eq(baseConhecimento.clinicaId, clinicaId)))
        .returning({ id: baseConhecimento.id });

      return linha ?? null;
    });

    if (!itemAtualizado) {
      res.status(404).json({ error: "Item não encontrado" });
      return;
    }

    res.json({ id: itemAtualizado.id });
  } catch (err) {
    next(err);
  }
});

baseConhecimentoRouter.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;

    const itemExcluido = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .delete(baseConhecimento)
        .where(and(eq(baseConhecimento.id, id), eq(baseConhecimento.clinicaId, clinicaId)))
        .returning({ id: baseConhecimento.id });

      return linha ?? null;
    });

    if (!itemExcluido) {
      res.status(404).json({ error: "Item não encontrado" });
      return;
    }

    res.json({ id: itemExcluido.id });
  } catch (err) {
    next(err);
  }
});
```

Note: em todas as 4 rotas, a resposta HTTP (`res.json`/`res.status`) só é chamada FORA do callback de `withClinicaContext`, depois que o `await` resolve (POST/PATCH/DELETE retornam um valor do callback e respondem depois; GET já responde naturalmente depois, já que só há uma leitura). Isso segue a lição do ciclo de RLS: nunca responder de dentro da transação, para não informar sucesso ao cliente antes do COMMIT.

- [ ] **Step 2: Montar `baseConhecimentoRouter` em `server/src/index.ts`**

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

- [ ] **Step 3: Rodar o typecheck do backend**

Run: `cd server && pnpm typecheck`
Expected: sem erros de tipo.

- [ ] **Step 4: Commit**

```bash
git add server/src/routes/base-conhecimento.ts server/src/index.ts
git commit -m "feat: adicionar rotas de base de conhecimento (listar, criar, atualizar, excluir)"
```

---

### Task 2: Módulo de API do painel e atualização dos componentes filhos

**Files:**
- Create: `painel/src/lib/api/base-conhecimento.ts`
- Modify: `painel/src/components/base-conhecimento/item-conhecimento-card.tsx`
- Modify: `painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx`
- Modify: `painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx`
- Delete: `painel/src/lib/mock-data/base-conhecimento.ts`

**Interfaces:**
- Consumes: `SessaoExpiradaError` de `@/lib/api/sessao` (já existente desde o ciclo do Dashboard).
- Produces: de `painel/src/lib/api/base-conhecimento.ts` — tipos `ItemConhecimento`, `SalvarItemConhecimentoPayload`; funções `fetchItensConhecimento()`, `criarItemConhecimento(payload)`, `atualizarItemConhecimento(id, payload)`, `excluirItemConhecimento(id)`. Consumidos pela Task 3.

**Conteúdo atual de `painel/src/components/base-conhecimento/item-conhecimento-card.tsx` (para referência do diff):**

```tsx
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ItemConhecimentoCardProps {
  item: ItemConhecimento;
  onEditar: () => void;
  onExcluir: () => void;
}

export function ItemConhecimentoCard({ item, onEditar, onExcluir }: ItemConhecimentoCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between">
        <CardTitle className="text-base">{item.titulo}</CardTitle>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={onEditar} aria-label="Editar item">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onExcluir} aria-label="Excluir item">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{item.conteudo}</p>
        <div className="flex flex-wrap gap-1">
          {item.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-brand-magenta/10 px-2 py-0.5 text-xs font-medium text-brand-magenta"
            >
              {tag}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
```

**Conteúdo atual de `painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx` (para referência do diff):**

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
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ItemConhecimentoFormDialogProps {
  aberto: boolean;
  itemEditando: ItemConhecimento | null;
  onFechar: () => void;
  onSalvar: (dados: { titulo: string; conteudo: string; tags: string[] }) => void;
}

export function ItemConhecimentoFormDialog({
  aberto,
  itemEditando,
  onFechar,
  onSalvar,
}: ItemConhecimentoFormDialogProps) {
  const [titulo, setTitulo] = useState("");
  const [conteudo, setConteudo] = useState("");
  const [tagsTexto, setTagsTexto] = useState("");

  useEffect(() => {
    if (aberto) {
      setTitulo(itemEditando?.titulo ?? "");
      setConteudo(itemEditando?.conteudo ?? "");
      setTagsTexto(itemEditando?.tags.join(", ") ?? "");
    }
  }, [aberto, itemEditando]);

  function handleSalvar() {
    const tags = Array.from(
      new Set(
        tagsTexto
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0),
      ),
    );
    onSalvar({ titulo: titulo.trim(), conteudo: conteudo.trim(), tags });
  }

  const valido = titulo.trim().length > 0 && conteudo.trim().length > 0;

  return (
    <Dialog open={aberto} onOpenChange={(valor) => !valor && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{itemEditando ? "Editar item" : "Novo item"}</DialogTitle>
          <DialogDescription>
            Esse conteúdo alimenta as respostas do agente de IA sobre a clínica.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="titulo">Título</Label>
            <Input
              id="titulo"
              value={titulo}
              onChange={(event) => setTitulo(event.target.value)}
              placeholder="Ex.: Política de cancelamento"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="conteudo">Conteúdo</Label>
            <Textarea
              id="conteudo"
              value={conteudo}
              onChange={(event) => setConteudo(event.target.value)}
              placeholder="Descreva o serviço, preço ou política em texto livre"
              rows={4}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tags">Tags (separadas por vírgula)</Label>
            <Input
              id="tags"
              value={tagsTexto}
              onChange={(event) => setTagsTexto(event.target.value)}
              placeholder="Ex.: serviço, preço, odontologia"
            />
          </div>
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

**Conteúdo atual de `painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx` (para referência do diff):**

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
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";

interface ExcluirItemAlertDialogProps {
  item: ItemConhecimento | null;
  onCancelar: () => void;
  onConfirmar: () => void;
}

export function ExcluirItemAlertDialog({
  item,
  onCancelar,
  onConfirmar,
}: ExcluirItemAlertDialogProps) {
  return (
    <AlertDialog open={item !== null} onOpenChange={(valor) => !valor && onCancelar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir &quot;{item?.titulo}&quot;?</AlertDialogTitle>
          <AlertDialogDescription>
            Essa ação não pode ser desfeita. O item será removido da base de
            conhecimento do agente.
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

- [ ] **Step 1: Criar `painel/src/lib/api/base-conhecimento.ts` com o conteúdo completo abaixo**

```ts
import { SessaoExpiradaError } from "./sessao";

export interface ItemConhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  tags: string[];
}

export interface SalvarItemConhecimentoPayload {
  titulo: string;
  conteudo: string;
  tags: string[];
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

export async function fetchItensConhecimento(): Promise<ItemConhecimento[]> {
  const resposta = await fetch("/api/painel/base-conhecimento");
  return tratarResposta<ItemConhecimento[]>(
    resposta,
    "Não foi possível carregar a base de conhecimento",
  );
}

export async function criarItemConhecimento(
  payload: SalvarItemConhecimentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch("/api/painel/base-conhecimento", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível criar o item");
}

export async function atualizarItemConhecimento(
  id: string,
  payload: SalvarItemConhecimentoPayload,
): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/base-conhecimento/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível atualizar o item");
}

export async function excluirItemConhecimento(id: string): Promise<{ id: string }> {
  const resposta = await fetch(`/api/painel/base-conhecimento/${id}`, {
    method: "DELETE",
  });
  return tratarResposta<{ id: string }>(resposta, "Não foi possível excluir o item");
}
```

- [ ] **Step 2: Atualizar o import em `painel/src/components/base-conhecimento/item-conhecimento-card.tsx`**

Trocar:

```ts
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";
```

por:

```ts
import type { ItemConhecimento } from "@/lib/api/base-conhecimento";
```

Nenhuma outra mudança neste arquivo.

- [ ] **Step 3: Atualizar o import em `painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx`**

Trocar:

```ts
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";
```

por:

```ts
import type { ItemConhecimento } from "@/lib/api/base-conhecimento";
```

Nenhuma outra mudança neste arquivo.

- [ ] **Step 4: Atualizar o import em `painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx`**

Trocar:

```ts
import type { ItemConhecimento } from "@/lib/mock-data/base-conhecimento";
```

por:

```ts
import type { ItemConhecimento } from "@/lib/api/base-conhecimento";
```

Nenhuma outra mudança neste arquivo.

- [ ] **Step 5: Apagar `painel/src/lib/mock-data/base-conhecimento.ts`**

```bash
git rm painel/src/lib/mock-data/base-conhecimento.ts
```

- [ ] **Step 6: Rodar o typecheck do painel**

Run: `cd painel && pnpm typecheck`
Expected: o ÚNICO erro remanescente deve estar em `painel/src/components/base-conhecimento/base-conhecimento-view.tsx` (que ainda importa de `@/lib/mock-data/base-conhecimento`, apagado neste step — será corrigido na Task 3). Se aparecer QUALQUER outro erro fora desse arquivo, investigue e corrija antes de prosseguir.

- [ ] **Step 7: Commit**

```bash
git add painel/src/lib/api/base-conhecimento.ts painel/src/components/base-conhecimento/item-conhecimento-card.tsx painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx
git commit -m "feat: adicionar modulo de API da base de conhecimento e atualizar imports dos componentes filhos"
```

Nota: `painel/src/lib/mock-data/base-conhecimento.ts` já foi removido via `git rm` no Step 5; o commit acima registra essa remoção junto.

---

### Task 3: `BaseConhecimentoView` com dados reais

**Files:**
- Modify: `painel/src/components/base-conhecimento/base-conhecimento-view.tsx`

**Interfaces:**
- Consumes: `fetchItensConhecimento`, `criarItemConhecimento`, `atualizarItemConhecimento`, `excluirItemConhecimento`, `type ItemConhecimento`, `type SalvarItemConhecimentoPayload` de `@/lib/api/base-conhecimento` (Task 2); `SessaoExpiradaError` de `@/lib/api/sessao`.

**Conteúdo atual de `painel/src/components/base-conhecimento/base-conhecimento-view.tsx` (para referência do diff):**

```tsx
"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ItemConhecimentoCard } from "./item-conhecimento-card";
import { ItemConhecimentoFormDialog } from "./item-conhecimento-form-dialog";
import { ExcluirItemAlertDialog } from "./excluir-item-alert-dialog";
import {
  ITENS_CONHECIMENTO_INICIAIS,
  type ItemConhecimento,
} from "@/lib/mock-data/base-conhecimento";

export function BaseConhecimentoView() {
  const [itens, setItens] = useState(ITENS_CONHECIMENTO_INICIAIS);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [itemEditando, setItemEditando] = useState<ItemConhecimento | null>(null);
  const [itemExcluindo, setItemExcluindo] = useState<ItemConhecimento | null>(null);

  function handleNovoItem() {
    setItemEditando(null);
    setDialogAberto(true);
  }

  function handleEditarItem(item: ItemConhecimento) {
    setItemEditando(item);
    setDialogAberto(true);
  }

  function handleSalvar(dados: { titulo: string; conteudo: string; tags: string[] }) {
    if (itemEditando) {
      setItens((atual) =>
        atual.map((item) => (item.id === itemEditando.id ? { ...item, ...dados } : item)),
      );
      toast.success("Item atualizado");
    } else {
      setItens((atual) => [...atual, { id: crypto.randomUUID(), ...dados }]);
      toast.success("Item adicionado");
    }
    setDialogAberto(false);
    setItemEditando(null);
  }

  function handleConfirmarExclusao() {
    if (!itemExcluindo) return;
    setItens((atual) => atual.filter((item) => item.id !== itemExcluindo.id));
    toast.success("Item excluído");
    setItemExcluindo(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Base de Conhecimento</h1>
          <p className="text-sm text-muted-foreground">
            Conteúdo que o agente de IA usa para responder sobre a clínica
          </p>
        </div>
        <Button onClick={handleNovoItem}>
          <Plus className="h-4 w-4" />
          Novo item
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {itens.map((item) => (
          <ItemConhecimentoCard
            key={item.id}
            item={item}
            onEditar={() => handleEditarItem(item)}
            onExcluir={() => setItemExcluindo(item)}
          />
        ))}
      </div>

      <ItemConhecimentoFormDialog
        aberto={dialogAberto}
        itemEditando={itemEditando}
        onFechar={() => {
          setDialogAberto(false);
          setItemEditando(null);
        }}
        onSalvar={handleSalvar}
      />

      <ExcluirItemAlertDialog
        item={itemExcluindo}
        onCancelar={() => setItemExcluindo(null)}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  );
}
```

- [ ] **Step 1: Substituir `painel/src/components/base-conhecimento/base-conhecimento-view.tsx` pelo conteúdo completo abaixo**

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ItemConhecimentoCard } from "./item-conhecimento-card";
import { ItemConhecimentoFormDialog } from "./item-conhecimento-form-dialog";
import { ExcluirItemAlertDialog } from "./excluir-item-alert-dialog";
import {
  atualizarItemConhecimento,
  criarItemConhecimento,
  excluirItemConhecimento,
  fetchItensConhecimento,
  type ItemConhecimento,
  type SalvarItemConhecimentoPayload,
} from "@/lib/api/base-conhecimento";
import { SessaoExpiradaError } from "@/lib/api/sessao";

export function BaseConhecimentoView() {
  const router = useRouter();
  const [itens, setItens] = useState<ItemConhecimento[] | null>(null);
  const [erro, setErro] = useState(false);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [itemEditando, setItemEditando] = useState<ItemConhecimento | null>(null);
  const [itemExcluindo, setItemExcluindo] = useState<ItemConhecimento | null>(null);

  const carregarItens = useCallback(() => {
    setErro(false);
    fetchItensConhecimento()
      .then(setItens)
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
      });
  }, [router]);

  useEffect(() => {
    carregarItens();
  }, [carregarItens]);

  function handleNovoItem() {
    setItemEditando(null);
    setDialogAberto(true);
  }

  function handleEditarItem(item: ItemConhecimento) {
    setItemEditando(item);
    setDialogAberto(true);
  }

  async function handleSalvar(dados: SalvarItemConhecimentoPayload) {
    try {
      if (itemEditando) {
        await atualizarItemConhecimento(itemEditando.id, dados);
        toast.success("Item atualizado");
      } else {
        await criarItemConhecimento(dados);
        toast.success("Item adicionado");
      }
      setDialogAberto(false);
      setItemEditando(null);
      carregarItens();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(
        itemEditando ? "Não foi possível atualizar o item" : "Não foi possível criar o item",
      );
    }
  }

  async function handleConfirmarExclusao() {
    if (!itemExcluindo) return;
    try {
      await excluirItemConhecimento(itemExcluindo.id);
      toast.success("Item excluído");
      setItemExcluindo(null);
      carregarItens();
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error("Não foi possível excluir o item");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Base de Conhecimento</h1>
          <p className="text-sm text-muted-foreground">
            Conteúdo que o agente de IA usa para responder sobre a clínica
          </p>
        </div>
        <Button onClick={handleNovoItem}>
          <Plus className="h-4 w-4" />
          Novo item
        </Button>
      </div>

      {erro ? (
        <div className="flex h-64 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
          Não foi possível carregar a base de conhecimento.
        </div>
      ) : !itens ? (
        <div className="flex h-64 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
          Carregando...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {itens.map((item) => (
            <ItemConhecimentoCard
              key={item.id}
              item={item}
              onEditar={() => handleEditarItem(item)}
              onExcluir={() => setItemExcluindo(item)}
            />
          ))}
        </div>
      )}

      <ItemConhecimentoFormDialog
        aberto={dialogAberto}
        itemEditando={itemEditando}
        onFechar={() => {
          setDialogAberto(false);
          setItemEditando(null);
        }}
        onSalvar={handleSalvar}
      />

      <ExcluirItemAlertDialog
        item={itemExcluindo}
        onCancelar={() => setItemExcluindo(null)}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  );
}
```

- [ ] **Step 2: Rodar o typecheck e o build do painel**

Run: `cd painel && pnpm typecheck && pnpm build`
Expected: sem erros de tipo, build concluído com sucesso.

- [ ] **Step 3: Commit**

```bash
git add painel/src/components/base-conhecimento/base-conhecimento-view.tsx
git commit -m "feat: buscar e mutar base de conhecimento com dados reais"
```

---

### Task 4: Documentação e verificação final

**Files:**
- Modify: `server/README.md`

**Interfaces:**
- Consumes: nenhuma nova.
- Produces: nenhuma nova — task de fechamento.

- [ ] **Step 1: Adicionar, em `server/README.md`, a nota sobre os novos endpoints**

Adicionar, próximo às seções já existentes (Dashboard/Agenda/RLS), o seguinte bloco:

```markdown
### Base de Conhecimento com dados reais

A tela de Base de Conhecimento do painel agora usa dados reais:
`GET/POST/PATCH/DELETE /painel/base-conhecimento` listam, criam,
atualizam e excluem itens (título, conteúdo, tags). Diferente da
Agenda, a exclusão aqui é definitiva (`DELETE` de verdade) — não há
conceito de status/soft-delete nessa tabela.
```

- [ ] **Step 2: Adicionar a checklist de verificação manual**

No mesmo arquivo, logo após a nota do Step 1, adicionar:

```markdown
### Verificar a Base de Conhecimento com dados reais

1. Com o Postgres, o backend e o painel já rodando (mesmos passos das
   checklists anteriores) e login feito, abra a tela Base de
   Conhecimento.
2. Crie um item novo (título, conteúdo, tags) e confirme que aparece
   na lista depois de salvar.
3. Edite o item (mude título, conteúdo e tags) e confirme que a
   mudança aparece na lista.
4. Exclua o item e confirme, direto no banco
   (`SELECT * FROM base_conhecimento WHERE id = '...'`), que a linha
   foi removida de verdade (diferente da Agenda, aqui não sobra
   nenhuma linha marcada como excluída).
```

- [ ] **Step 3: Rodar o typecheck e o build dos dois projetos, como verificação final da branch**

Run: `cd server && pnpm typecheck`
Run: `cd painel && pnpm typecheck && pnpm build`
Expected: ambos sem erros.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: documentar endpoints e verificacao manual da base de conhecimento"
```
