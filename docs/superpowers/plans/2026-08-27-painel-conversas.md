# Painel do Dono — Tela de Conversas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar a tela de Conversas do Painel do Dono — lista de conversas com status, histórico de mensagens com 3 origens visuais distintas, pausar/retomar o agente, resposta manual, e indicador de janela de 24h — tudo com dados mockados, substituindo o placeholder "em breve" existente.

**Architecture:** Uma página client-side (`ConversasView`) orquestra o estado local de seleção/pausa/mensagens sobre uma lista de conversas mockadas; componentes de apresentação puros (`StatusBadge`, `Janela24hBadge`, `MensagemBubble`) não têm estado próprio.

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui (`Input`, `Button`, `Textarea` — este último novo nesta etapa), lucide-react, pnpm.

**Spec:** `docs/superpowers/specs/2026-08-27-painel-conversas-design.md`

## Global Constraints

- Sem integração real — dados mockados em `src/lib/mock-data/conversas.ts`, sem conexão ao `/server`.
- 3 status de conversa: `respondendo` (verde), `pausado` (âmbar), `aguardando` (cinza/neutro).
- 3 origens de mensagem com estilos visuais distintos: `lead` (esquerda, neutro), `agente` (direita, `bg-brand-magenta/10` + ícone sparkles), `clinica` (direita, `bg-brand-magenta` sólido).
- Indicador de janela de 24h com 3 níveis de cor: verde (≥6h restantes), âmbar (entre 2h e 6h), vermelho (<2h ou expirada).
- Caixa de resposta manual só habilitada quando a conversa está `pausado`.
- Layout lista+detalhe lado a lado no desktop; no mobile, alterna entre lista e detalhe (com botão de voltar), sem sub-rota `/conversas/[id]`.
- Sem testes automatizados — verificação via `pnpm build` (typecheck) + checagem manual, mesmo padrão dos sub-projetos anteriores do painel.
- Todo componente shadcn novo (`Textarea`) vem via CLI, seguindo o padrão já estabelecido (esta versão do shadcn usa `@base-ui/react`, não Radix — qualquer prop `asChild` em exemplos vira `render`, mas nenhum componente desta tarefa usa overlay/Dialog, então isso não deve ser necessário aqui).

---

### Task 1: Dados mockados e componentes de apresentação (status, janela 24h, balão de mensagem)

**Files:**
- Create: `painel/src/lib/mock-data/conversas.ts`
- Create: `painel/src/components/conversas/status-badge.tsx`
- Create: `painel/src/components/conversas/janela-24h-badge.tsx`
- Create: `painel/src/components/conversas/mensagem-bubble.tsx`

**Interfaces:**
- Produces: tipos `ConversaStatus`, `OrigemMensagem`, `Mensagem`, `Conversa`, e a função `getConversasMock(): Conversa[]` exportados de `@/lib/mock-data/conversas`; componentes `StatusBadge({ status })`, `Janela24hBadge({ expiraEm })`, `MensagemBubble({ mensagem })` — consumidos pelas Tasks 2-4.

- [ ] **Step 1: Criar `painel/src/lib/mock-data/conversas.ts`**

```ts
export type ConversaStatus = "respondendo" | "pausado" | "aguardando";
export type OrigemMensagem = "lead" | "agente" | "clinica";

export interface Mensagem {
  id: string;
  origem: OrigemMensagem;
  conteudo: string;
  enviadaEm: string;
}

export interface Conversa {
  id: string;
  leadNome: string;
  leadTelefone: string;
  status: ConversaStatus;
  janela24hExpiraEm: string;
  mensagens: Mensagem[];
}

function horasAtras(horas: number): string {
  return new Date(Date.now() - horas * 60 * 60 * 1000).toISOString();
}

function minutosAtras(minutos: number): string {
  return new Date(Date.now() - minutos * 60 * 1000).toISOString();
}

function horasNoFuturo(horas: number): string {
  return new Date(Date.now() + horas * 60 * 60 * 1000).toISOString();
}

export function getConversasMock(): Conversa[] {
  return [
    {
      id: "1",
      leadNome: "Marina Costa",
      leadTelefone: "+55 11 91234-5678",
      status: "respondendo",
      janela24hExpiraEm: horasNoFuturo(22),
      mensagens: [
        {
          id: "1-1",
          origem: "lead",
          conteudo: "Oi, vocês fazem clareamento dental?",
          enviadaEm: horasAtras(2),
        },
        {
          id: "1-2",
          origem: "agente",
          conteudo:
            "Olá, Marina! Sim, fazemos clareamento a laser e com moldeira. Quer que eu verifique horários disponíveis?",
          enviadaEm: minutosAtras(115),
        },
        {
          id: "1-3",
          origem: "lead",
          conteudo: "Quero sim, tem algum horário essa semana?",
          enviadaEm: minutosAtras(90),
        },
      ],
    },
    {
      id: "2",
      leadNome: "Rafael Nunes",
      leadTelefone: "+55 21 98888-1122",
      status: "pausado",
      janela24hExpiraEm: horasNoFuturo(1.5),
      mensagens: [
        {
          id: "2-1",
          origem: "lead",
          conteudo: "Bom dia, gostaria de remarcar minha consulta.",
          enviadaEm: horasAtras(5),
        },
        {
          id: "2-2",
          origem: "agente",
          conteudo:
            "Bom dia, Rafael! Posso te ajudar com isso. Qual seria o novo dia de preferência?",
          enviadaEm: horasAtras(4.9),
        },
        {
          id: "2-3",
          origem: "lead",
          conteudo: "Na verdade prefiro falar com alguém, é sobre um caso específico.",
          enviadaEm: horasAtras(4),
        },
        {
          id: "2-4",
          origem: "clinica",
          conteudo: "Oi Rafael, aqui é a Dra. Ana. Pode me contar o que aconteceu?",
          enviadaEm: horasAtras(3.8),
        },
      ],
    },
    {
      id: "3",
      leadNome: "Juliana Alves",
      leadTelefone: "+55 11 97777-3344",
      status: "aguardando",
      janela24hExpiraEm: horasNoFuturo(18),
      mensagens: [
        {
          id: "3-1",
          origem: "agente",
          conteudo:
            "Oi Juliana! Vi que você demonstrou interesse em harmonização facial. Posso te passar mais detalhes?",
          enviadaEm: horasAtras(6),
        },
      ],
    },
    {
      id: "4",
      leadNome: "Pedro Menezes",
      leadTelefone: "+55 41 96666-7788",
      status: "respondendo",
      janela24hExpiraEm: horasNoFuturo(20),
      mensagens: [
        {
          id: "4-1",
          origem: "lead",
          conteudo: "Quanto custa uma limpeza de pele?",
          enviadaEm: horasAtras(1),
        },
        {
          id: "4-2",
          origem: "agente",
          conteudo: "A limpeza de pele profunda custa R$ 180. Quer que eu agende para você?",
          enviadaEm: minutosAtras(55),
        },
      ],
    },
    {
      id: "5",
      leadNome: "Camila Duarte",
      leadTelefone: "+55 11 95555-9900",
      status: "pausado",
      janela24hExpiraEm: horasNoFuturo(0.5),
      mensagens: [
        {
          id: "5-1",
          origem: "lead",
          conteudo: "Vocês atendem convênio odontológico?",
          enviadaEm: horasAtras(23),
        },
        {
          id: "5-2",
          origem: "clinica",
          conteudo: "Oi Camila! Atendemos alguns convênios sim, vou verificar se o seu está na lista.",
          enviadaEm: horasAtras(22.5),
        },
      ],
    },
  ];
}
```

- [ ] **Step 2: Criar `painel/src/components/conversas/status-badge.tsx`**

```tsx
import { cn } from "@/lib/utils";
import type { ConversaStatus } from "@/lib/mock-data/conversas";

const STATUS_LABEL: Record<ConversaStatus, string> = {
  respondendo: "Respondendo",
  pausado: "Pausado",
  aguardando: "Aguardando",
};

const STATUS_CLASSNAME: Record<ConversaStatus, string> = {
  respondendo:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  pausado: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  aguardando: "bg-muted text-muted-foreground",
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

- [ ] **Step 3: Criar `painel/src/components/conversas/janela-24h-badge.tsx`**

```tsx
"use client";

import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

type Nivel = "verde" | "ambar" | "vermelho";

function formatarTempoRestante(expiraEm: string): { texto: string; nivel: Nivel } {
  const restanteMs = new Date(expiraEm).getTime() - Date.now();
  const restanteMin = Math.max(0, Math.round(restanteMs / 60000));
  const horas = Math.floor(restanteMin / 60);
  const minutos = restanteMin % 60;
  const texto = restanteMin <= 0 ? "Janela expirada" : `${horas}h ${minutos}min restantes`;

  let nivel: Nivel = "verde";
  if (restanteMin <= 0 || restanteMin < 120) {
    nivel = "vermelho";
  } else if (restanteMin < 360) {
    nivel = "ambar";
  }

  return { texto, nivel };
}

const NIVEL_CLASSNAME: Record<Nivel, string> = {
  verde: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  ambar: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  vermelho: "bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400",
};

export function Janela24hBadge({ expiraEm }: { expiraEm: string }) {
  const { texto, nivel } = formatarTempoRestante(expiraEm);

  return (
    <span
      title="Depois desse prazo, só é possível reabrir a conversa com um template aprovado pela Meta"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        NIVEL_CLASSNAME[nivel],
      )}
    >
      <Clock className="h-3 w-3" />
      {texto}
    </span>
  );
}
```

- [ ] **Step 4: Criar `painel/src/components/conversas/mensagem-bubble.tsx`**

```tsx
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Mensagem } from "@/lib/mock-data/conversas";

function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function MensagemBubble({ mensagem }: { mensagem: Mensagem }) {
  const isLead = mensagem.origem === "lead";
  const isAgente = mensagem.origem === "agente";

  return (
    <div className={cn("flex", isLead ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "max-w-[75%] rounded-2xl px-4 py-2 text-sm",
          isLead && "bg-muted text-foreground",
          isAgente && "bg-brand-magenta/10 text-foreground",
          !isLead && !isAgente && "bg-brand-magenta text-brand-magenta-foreground",
        )}
      >
        {isAgente && (
          <div className="mb-1 flex items-center gap-1 text-xs font-medium text-brand-magenta">
            <Sparkles className="h-3 w-3" />
            Agente IA
          </div>
        )}
        <p>{mensagem.conteudo}</p>
        <p
          className={cn(
            "mt-1 text-right text-[10px]",
            isLead || isAgente ? "text-muted-foreground" : "text-brand-magenta-foreground/70",
          )}
        >
          {formatarHorario(mensagem.enviadaEm)}
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros (nenhum destes componentes é usado em nenhuma página ainda, mas devem compilar isoladamente).

- [ ] **Step 6: Commit**

```bash
cd .. && git add painel/src/lib/mock-data/conversas.ts painel/src/components/conversas/status-badge.tsx painel/src/components/conversas/janela-24h-badge.tsx painel/src/components/conversas/mensagem-bubble.tsx
git commit -m "feat: add conversas mock data and status/window/bubble display components"
```

---

### Task 2: Lista de conversas com busca

**Files:**
- Create: `painel/src/components/conversas/conversa-list.tsx`

**Interfaces:**
- Consumes: `Conversa` de `@/lib/mock-data/conversas`, `StatusBadge` de `./status-badge` (Task 1), `Input` de `@/components/ui/input` (já existe desde a Fundação), `cn()` de `@/lib/utils`.
- Produces: `ConversaList({ conversas, selecionadaId, onSelecionar })` — consumido pela Task 4.

- [ ] **Step 1: Criar `painel/src/components/conversas/conversa-list.tsx`**

```tsx
"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "./status-badge";
import { cn } from "@/lib/utils";
import type { Conversa } from "@/lib/mock-data/conversas";

function formatarHorarioRelativo(iso: string): string {
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.round(minutos / 60);
  return `há ${horas}h`;
}

interface ConversaListProps {
  conversas: Conversa[];
  selecionadaId: string;
  onSelecionar: (id: string) => void;
}

export function ConversaList({ conversas, selecionadaId, onSelecionar }: ConversaListProps) {
  const [busca, setBusca] = useState("");

  const conversasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return conversas;
    return conversas.filter(
      (conversa) =>
        conversa.leadNome.toLowerCase().includes(termo) ||
        conversa.leadTelefone.toLowerCase().includes(termo),
    );
  }, [busca, conversas]);

  return (
    <div className="flex h-full w-full flex-col border-r">
      <div className="border-b p-3">
        <Input
          placeholder="Buscar por nome ou telefone"
          value={busca}
          onChange={(event) => setBusca(event.target.value)}
        />
      </div>
      <div className="flex-1 overflow-y-auto">
        {conversasFiltradas.map((conversa) => {
          const ultimaMensagem = conversa.mensagens[conversa.mensagens.length - 1];
          return (
            <button
              key={conversa.id}
              type="button"
              onClick={() => onSelecionar(conversa.id)}
              className={cn(
                "flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors hover:bg-muted",
                conversa.id === selecionadaId && "bg-brand-magenta/10",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{conversa.leadNome}</span>
                <StatusBadge status={conversa.status} />
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {ultimaMensagem?.conteudo ?? "Sem mensagens"}
              </p>
              <span className="text-xs text-muted-foreground">
                {ultimaMensagem ? formatarHorarioRelativo(ultimaMensagem.enviadaEm) : ""}
              </span>
            </button>
          );
        })}
        {conversasFiltradas.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">Nenhuma conversa encontrada.</p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 3: Commit**

```bash
cd .. && git add painel/src/components/conversas/conversa-list.tsx
git commit -m "feat: add conversa list with search filter"
```

---

### Task 3: Detalhe da conversa (histórico, pausar/retomar, resposta manual)

**Files:**
- Create: `painel/src/components/ui/textarea.tsx` (gerado pelo shadcn CLI)
- Create: `painel/src/components/conversas/conversa-detail.tsx`

**Interfaces:**
- Consumes: `Conversa` de `@/lib/mock-data/conversas`; `StatusBadge` (Task 1), `Janela24hBadge` (Task 1), `MensagemBubble` (Task 1); `Button` de `@/components/ui/button` (já existe); `Textarea` de `@/components/ui/textarea` (novo nesta tarefa).
- Produces: `ConversaDetail({ conversa, onTogglePausado, onEnviarMensagem, onVoltar })` — consumido pela Task 4. `onTogglePausado: () => void` alterna entre `pausado`/`respondendo`; `onEnviarMensagem: (texto: string) => void` adiciona uma mensagem de origem `clinica`; `onVoltar: () => void` volta para a lista no layout mobile.

- [ ] **Step 1: Adicionar o componente `Textarea` do shadcn**

```bash
cd painel
pnpm dlx shadcn@latest add textarea --yes
```

- [ ] **Step 2: Criar `painel/src/components/conversas/conversa-detail.tsx`**

```tsx
"use client";

import { useState } from "react";
import { ArrowLeft, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "./status-badge";
import { Janela24hBadge } from "./janela-24h-badge";
import { MensagemBubble } from "./mensagem-bubble";
import type { Conversa } from "@/lib/mock-data/conversas";

interface ConversaDetailProps {
  conversa: Conversa;
  onTogglePausado: () => void;
  onEnviarMensagem: (texto: string) => void;
  onVoltar: () => void;
}

export function ConversaDetail({
  conversa,
  onTogglePausado,
  onEnviarMensagem,
  onVoltar,
}: ConversaDetailProps) {
  const [rascunho, setRascunho] = useState("");
  const pausado = conversa.status === "pausado";

  function handleEnviar() {
    const texto = rascunho.trim();
    if (!texto) return;
    onEnviarMensagem(texto);
    setRascunho("");
  }

  return (
    <div className="flex h-full flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="flex items-center gap-3">
          <Button
            size="icon"
            variant="ghost"
            className="md:hidden"
            onClick={onVoltar}
            aria-label="Voltar para a lista"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <p className="font-medium">{conversa.leadNome}</p>
            <p className="text-sm text-muted-foreground">{conversa.leadTelefone}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={conversa.status} />
          <Janela24hBadge expiraEm={conversa.janela24hExpiraEm} />
          <Button size="sm" variant={pausado ? "default" : "outline"} onClick={onTogglePausado}>
            {pausado ? (
              <>
                <Play className="h-4 w-4" /> Retomar agente
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" /> Pausar agente
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {conversa.mensagens.map((mensagem) => (
          <MensagemBubble key={mensagem.id} mensagem={mensagem} />
        ))}
      </div>

      <div className="border-t p-4">
        <Textarea
          value={rascunho}
          onChange={(event) => setRascunho(event.target.value)}
          placeholder={pausado ? "Digite sua resposta..." : "Pause o agente para responder manualmente"}
          disabled={!pausado}
          rows={2}
        />
        <div className="mt-2 flex justify-end">
          <Button size="sm" disabled={!pausado || !rascunho.trim()} onClick={handleEnviar}>
            Enviar
          </Button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verificar o typecheck**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Commit**

```bash
cd .. && git add painel/src/components/ui/textarea.tsx painel/src/components/conversas/conversa-detail.tsx painel/package.json painel/pnpm-lock.yaml
git commit -m "feat: add conversa detail with pause/resume and manual reply"
```

---

### Task 4: Orquestração (ConversasView) e página real

**Files:**
- Create: `painel/src/components/conversas/conversas-view.tsx`
- Modify: `painel/src/app/(painel)/conversas/page.tsx` (substitui o placeholder "em breve" da Fundação)

**Interfaces:**
- Consumes: `ConversaList` (Task 2), `ConversaDetail` (Task 3), `getConversasMock`/`Conversa` de `@/lib/mock-data/conversas` (Task 1).
- Produces: `ConversasView({ conversasIniciais })` — ponto de entrada usado pela página `/conversas`.

- [ ] **Step 1: Criar `painel/src/components/conversas/conversas-view.tsx`**

```tsx
"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { ConversaList } from "./conversa-list";
import { ConversaDetail } from "./conversa-detail";
import type { Conversa } from "@/lib/mock-data/conversas";

export function ConversasView({ conversasIniciais }: { conversasIniciais: Conversa[] }) {
  const [conversas, setConversas] = useState(conversasIniciais);
  const [selecionadaId, setSelecionadaId] = useState(conversasIniciais[0]?.id ?? "");

  const conversaSelecionada = useMemo(
    () => conversas.find((conversa) => conversa.id === selecionadaId),
    [conversas, selecionadaId],
  );

  function handleTogglePausado() {
    setConversas((atual) =>
      atual.map((conversa) =>
        conversa.id === selecionadaId
          ? {
              ...conversa,
              status: conversa.status === "pausado" ? "respondendo" : "pausado",
            }
          : conversa,
      ),
    );
  }

  function handleEnviarMensagem(texto: string) {
    setConversas((atual) =>
      atual.map((conversa) =>
        conversa.id === selecionadaId
          ? {
              ...conversa,
              mensagens: [
                ...conversa.mensagens,
                {
                  id: `${conversa.id}-${conversa.mensagens.length + 1}`,
                  origem: "clinica" as const,
                  conteudo: texto,
                  enviadaEm: new Date().toISOString(),
                },
              ],
            }
          : conversa,
      ),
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
        {conversaSelecionada ? (
          <ConversaDetail
            conversa={conversaSelecionada}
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

- [ ] **Step 2: Substituir `painel/src/app/(painel)/conversas/page.tsx` por completo**

```tsx
import { ConversasView } from "@/components/conversas/conversas-view";
import { getConversasMock } from "@/lib/mock-data/conversas";

export default function ConversasPage() {
  return <ConversasView conversasIniciais={getConversasMock()} />;
}
```

- [ ] **Step 3: Verificar o build**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Verificar a rota**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/conversas
kill %1
```

Esperado: `200` (ajuste a porta se `3000` estiver ocupada — verifique a saída do `pnpm dev` para a porta real escolhida).

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/conversas/conversas-view.tsx "painel/src/app/(painel)/conversas/page.tsx"
git commit -m "feat: wire up conversas page with list/detail orchestration"
```

---

### Task 5: Verificação final e atualização do README

**Files:**
- Modify: `painel/README.md`

**Interfaces:** Nenhuma — tarefa de documentação e verificação, sem novo código de produto.

- [ ] **Step 1: Rodar o build final**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros — confirma que as 4 tarefas anteriores continuam funcionando juntas.

- [ ] **Step 2: Editar `painel/README.md`**

Na seção "## Status", adicione a informação de que a tela de Conversas agora tem funcionalidade real (mockada). Troque a frase atual que lista "Conversas" entre as telas "em breve" — ela deve sair dessa lista e ganhar sua própria menção. Adicione também um item ao final da lista de "Checklist de verificação manual" existente:

```markdown
- [ ] `/conversas`: lista de conversas com busca funcionando; selecionar uma
      conversa mostra o histórico à direita; "Pausar agente" muda o status
      e habilita a caixa de resposta manual; enviar uma mensagem manual
      aparece no histórico; "Retomar agente" desabilita a caixa de novo;
      o badge de janela de 24h muda de cor conforme a conversa mockada
      (verde/âmbar/vermelho); em largura mobile, selecionar uma conversa
      esconde a lista e mostra um botão de voltar.
```

E ajuste a frase da seção "## Status" que hoje diz algo como "As demais telas (Conversas, Templates, Agenda, Base de Conhecimento, Configurações) existem na navegação como 'em breve'" para remover "Conversas" dessa lista, já que agora tem funcionalidade real (mockada).

- [ ] **Step 3: Commit**

```bash
git add painel/README.md
git commit -m "docs: document conversas screen status and manual verification checklist"
```
