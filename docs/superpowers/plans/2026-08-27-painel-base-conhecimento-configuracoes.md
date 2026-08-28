# Painel do Dono — Telas de Base de Conhecimento e Configurações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar o CRUD mockado da Base de Conhecimento (criar/editar/excluir itens que alimentam o RAG do agente) e o formulário de Configurações da clínica (dados, tom de voz, regras de agendamento, horário de funcionamento), fechando as 7 telas do Painel do Dono.

**Architecture:** Duas telas independentes, cada uma com um componente orquestrador client-side segurando o estado local (sem persistência real). Base de Conhecimento reaproveita `Dialog` (criar/editar) e adiciona `AlertDialog` (confirmação de exclusão). Configurações é um formulário de página única com `Select`, `Textarea` e o novo `Switch` para os dias da semana.

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui (`AlertDialog`, `Switch` — novos nesta etapa; `Dialog`/`Select`/`Textarea`/`Input`/`Button`/`sonner` já existentes), lucide-react, pnpm.

**Spec:** `docs/superpowers/specs/2026-08-27-painel-base-conhecimento-configuracoes-design.md`

## Global Constraints

- Sem integração real — dados mockados em `src/lib/mock-data/base-conhecimento.ts` e `src/lib/mock-data/configuracoes.ts`, sem conexão ao `/server`.
- Nenhum dos dois mocks depende do relógio, então são `const`/objetos estáticos — **não** precisam do padrão client-side por `useEffect` usado em Conversas/Agenda (isso só é necessário para dados calculados a partir de `Date.now()`).
- Base de Conhecimento: campos `titulo`/`conteudo`/`tags` (alinhados ao schema real do backend, `db/migrations/0001_init.sql`), não campos específicos de serviço/preço.
- Componentes shadcn deste projeto usam `@base-ui/react`, não Radix — qualquer prop `asChild` de exemplos vira `render` (já visto em `Sheet`/`Dialog`). O `Select` precisa da prop `items` (mapeando `{ value, label }`) para o `SelectValue` mostrar o rótulo certo em vez do valor cru — lição da tela de Templates.
- Toda ação mockada (criar/editar/excluir item; salvar configurações) mostra um toast via `sonner` (já configurado nos sub-projetos anteriores).
- IDs de novos itens gerados com `crypto.randomUUID()` (evita a fragilidade de gerar ID por tamanho de array, já observada na tela de Conversas).
- Sem testes automatizados — verificação via `pnpm build` (typecheck) + checagem manual, mesmo padrão dos sub-projetos anteriores.

---

### Task 1: Infraestrutura AlertDialog/Switch e dados mockados

**Files:**
- Create: `painel/src/components/ui/alert-dialog.tsx` (gerado pelo shadcn CLI)
- Create: `painel/src/components/ui/switch.tsx` (gerado pelo shadcn CLI)
- Create: `painel/src/lib/mock-data/base-conhecimento.ts`
- Create: `painel/src/lib/mock-data/configuracoes.ts`

**Interfaces:**
- Produces: componentes `AlertDialog`/`AlertDialogAction`/`AlertDialogCancel`/`AlertDialogContent`/`AlertDialogDescription`/`AlertDialogFooter`/`AlertDialogHeader`/`AlertDialogTitle` de `@/components/ui/alert-dialog`; `Switch` de `@/components/ui/switch`; tipo `ItemConhecimento` e `ITENS_CONHECIMENTO_INICIAIS` de `@/lib/mock-data/base-conhecimento`; tipos `HorarioDia`/`ConfiguracoesClinica` e `CONFIGURACOES_INICIAIS` de `@/lib/mock-data/configuracoes` — consumidos pelas Tasks 2-5.

- [ ] **Step 1: Adicionar os componentes shadcn**

```bash
cd painel
pnpm dlx shadcn@latest add alert-dialog switch --yes
```

- [ ] **Step 2: Criar `painel/src/lib/mock-data/base-conhecimento.ts`**

```ts
export interface ItemConhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  tags: string[];
}

export const ITENS_CONHECIMENTO_INICIAIS: ItemConhecimento[] = [
  {
    id: "1",
    titulo: "Horário de atendimento",
    conteudo:
      "Atendemos de segunda a sexta, das 9h às 18h, e aos sábados das 9h às 13h.",
    tags: ["horário", "geral"],
  },
  {
    id: "2",
    titulo: "Clareamento dental",
    conteudo:
      "Oferecemos clareamento a laser (R$ 450) e com moldeira (R$ 280). Duração média de 1h.",
    tags: ["serviço", "preço", "odontologia"],
  },
  {
    id: "3",
    titulo: "Política de cancelamento",
    conteudo:
      "Cancelamentos devem ser feitos com pelo menos 24h de antecedência, sem custo. Cancelamentos de última hora podem gerar cobrança de 50% do valor da consulta.",
    tags: ["política", "cancelamento"],
  },
  {
    id: "4",
    titulo: "Harmonização facial",
    conteudo:
      "Procedimento de harmonização facial com ácido hialurônico, a partir de R$ 800 por região tratada.",
    tags: ["serviço", "preço", "estética"],
  },
];
```

- [ ] **Step 3: Criar `painel/src/lib/mock-data/configuracoes.ts`**

```ts
export interface HorarioDia {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

export interface ConfiguracoesClinica {
  nome: string;
  tipo: "odontologica" | "estetica" | "outro";
  telefoneWhatsapp: string;
  tomDeVoz: string;
  duracaoPadraoMinutos: number;
  antecedenciaMinimaHoras: number;
  horarioFuncionamento: HorarioDia[];
}

export const CONFIGURACOES_INICIAIS: ConfiguracoesClinica = {
  nome: "Clínica Sorriso",
  tipo: "odontologica",
  telefoneWhatsapp: "+55 11 91234-0000",
  tomDeVoz:
    "Seja acolhedor e profissional. Use uma linguagem simples, sem jargões técnicos. Sempre confirme o nome do paciente antes de agendar.",
  duracaoPadraoMinutos: 60,
  antecedenciaMinimaHoras: 2,
  horarioFuncionamento: [
    { dia: "Segunda", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Terça", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Quarta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Quinta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Sexta", ativo: true, abertura: "09:00", fechamento: "18:00" },
    { dia: "Sábado", ativo: true, abertura: "09:00", fechamento: "13:00" },
    { dia: "Domingo", ativo: false, abertura: "09:00", fechamento: "13:00" },
  ],
};
```

- [ ] **Step 4: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/ui/alert-dialog.tsx painel/src/components/ui/switch.tsx painel/src/lib/mock-data/base-conhecimento.ts painel/src/lib/mock-data/configuracoes.ts painel/package.json painel/pnpm-lock.yaml
git commit -m "feat: add alert-dialog/switch infrastructure and mock data for knowledge base and settings"
```

---

### Task 2: Componentes de apresentação da Base de Conhecimento (card, formulário, confirmação de exclusão)

**Files:**
- Create: `painel/src/components/base-conhecimento/item-conhecimento-card.tsx`
- Create: `painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx`
- Create: `painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx`

**Interfaces:**
- Consumes: `ItemConhecimento` de `@/lib/mock-data/base-conhecimento` (Task 1); `Dialog`/`AlertDialog` e correlatos de `@/components/ui/*` (Task 1); `Button`/`Card`/`Input`/`Label`/`Textarea` já existentes.
- Produces: `ItemConhecimentoCard({ item, onEditar, onExcluir })`, `ItemConhecimentoFormDialog({ aberto, itemEditando, onFechar, onSalvar })`, `ExcluirItemAlertDialog({ item, onCancelar, onConfirmar })` — consumidos pela Task 3.

- [ ] **Step 1: Criar `painel/src/components/base-conhecimento/item-conhecimento-card.tsx`**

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

- [ ] **Step 2: Criar `painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx`**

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
    const tags = tagsTexto
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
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

- [ ] **Step 3: Criar `painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx`**

```tsx
"use client";

import { Button } from "@/components/ui/button";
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
          <AlertDialogCancel render={<Button variant="outline" />}>Cancelar</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" />} onClick={onConfirmar}>
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

Depois de criar o arquivo, confira `painel/src/components/ui/alert-dialog.tsx` (gerado na Task 1): se `AlertDialogCancel`/`AlertDialogAction` não aceitarem a prop `render` da forma usada acima (ex: se a API real for diferente), ajuste conforme o componente real gerado — o `pnpm build` do Step 4 vai acusar qualquer incompatibilidade de tipo que você não ajustar.

- [ ] **Step 4: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/base-conhecimento/item-conhecimento-card.tsx painel/src/components/base-conhecimento/item-conhecimento-form-dialog.tsx painel/src/components/base-conhecimento/excluir-item-alert-dialog.tsx
git commit -m "feat: add knowledge base card, form dialog and delete confirmation components"
```

---

### Task 3: Orquestração da Base de Conhecimento e página real

**Files:**
- Create: `painel/src/components/base-conhecimento/base-conhecimento-view.tsx`
- Modify: `painel/src/app/(painel)/base-conhecimento/page.tsx` (substitui o placeholder "em breve" da Fundação)

**Interfaces:**
- Consumes: `ItemConhecimentoCard`, `ItemConhecimentoFormDialog`, `ExcluirItemAlertDialog` (Task 2); `ITENS_CONHECIMENTO_INICIAIS`/`ItemConhecimento` de `@/lib/mock-data/base-conhecimento` (Task 1); `toast` de `sonner`.
- Produces: `BaseConhecimentoView` — ponto de entrada usado pela página `/base-conhecimento`.

- [ ] **Step 1: Criar `painel/src/components/base-conhecimento/base-conhecimento-view.tsx`**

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

- [ ] **Step 2: Substituir `painel/src/app/(painel)/base-conhecimento/page.tsx` por completo**

```tsx
import { BaseConhecimentoView } from "@/components/base-conhecimento/base-conhecimento-view";

export default function BaseConhecimentoPage() {
  return <BaseConhecimentoView />;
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
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/base-conhecimento
kill %1
```

Esperado: `200` (ajuste a porta se `3000` estiver ocupada).

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/base-conhecimento/base-conhecimento-view.tsx "painel/src/app/(painel)/base-conhecimento/page.tsx"
git commit -m "feat: wire up base de conhecimento page with crud orchestration"
```

---

### Task 4: Componente de linha de horário (Configurações)

**Files:**
- Create: `painel/src/components/configuracoes/horario-dia-row.tsx`

**Interfaces:**
- Consumes: `HorarioDia` de `@/lib/mock-data/configuracoes` (Task 1); `Input` já existente; `Switch` de `@/components/ui/switch` (Task 1).
- Produces: `HorarioDiaRow({ horario, onAlterar })` — consumido pela Task 5.

- [ ] **Step 1: Criar `painel/src/components/configuracoes/horario-dia-row.tsx`**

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
          />
          <span className="text-sm text-muted-foreground">até</span>
          <Input
            type="time"
            value={horario.fechamento}
            onChange={(event) => onAlterar({ ...horario, fechamento: event.target.value })}
            className="w-28"
          />
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">Fechado</span>
      )}
    </div>
  );
}
```

Confira a assinatura real de `onCheckedChange` no `Switch` gerado (Task 1) — se o parâmetro vier com um tipo diferente de `boolean` puro (improvável, mas já aconteceu com o `Select`), ajuste conforme a API real; o `pnpm build` do Step 2 acusa qualquer incompatibilidade não ajustada.

- [ ] **Step 2: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros (o componente ainda não é usado em nenhuma página, mas deve compilar isoladamente).

- [ ] **Step 3: Commit**

```bash
cd .. && git add painel/src/components/configuracoes/horario-dia-row.tsx
git commit -m "feat: add weekly schedule row component for settings"
```

---

### Task 5: Orquestração de Configurações e página real

**Files:**
- Create: `painel/src/components/configuracoes/configuracoes-view.tsx`
- Modify: `painel/src/app/(painel)/configuracoes/page.tsx` (substitui o placeholder "em breve" da Fundação)

**Interfaces:**
- Consumes: `HorarioDiaRow` (Task 4); `CONFIGURACOES_INICIAIS`/`ConfiguracoesClinica`/`HorarioDia` de `@/lib/mock-data/configuracoes` (Task 1); `Card`/`Input`/`Label`/`Select`/`Textarea`/`Button` já existentes; `toast` de `sonner`.
- Produces: `ConfiguracoesView` — ponto de entrada usado pela página `/configuracoes`.

- [ ] **Step 1: Criar `painel/src/components/configuracoes/configuracoes-view.tsx`**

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
                <SelectTrigger id="tipo">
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
            <Label>Número de WhatsApp conectado</Label>
            <div className="flex items-center gap-2">
              <Input value={config.telefoneWhatsapp} readOnly />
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
        <CardContent>
          <Textarea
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

- [ ] **Step 2: Substituir `painel/src/app/(painel)/configuracoes/page.tsx` por completo**

```tsx
import { ConfiguracoesView } from "@/components/configuracoes/configuracoes-view";

export default function ConfiguracoesPage() {
  return <ConfiguracoesView />;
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
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/configuracoes
kill %1
```

Esperado: `200` (ajuste a porta se `3000` estiver ocupada).

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/configuracoes/configuracoes-view.tsx "painel/src/app/(painel)/configuracoes/page.tsx"
git commit -m "feat: wire up configuracoes page with settings form"
```

---

### Task 6: Verificação final, remoção das flags "em breve" e atualização do README

**Files:**
- Modify: `painel/src/components/layout/nav-items.ts`
- Modify: `painel/README.md`

**Interfaces:** Nenhuma nova — ajuste final de navegação e documentação.

- [ ] **Step 1: Rodar o build final**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros — confirma que as 5 tarefas anteriores continuam funcionando juntas.

- [ ] **Step 2: Remover as flags `comingSoon` restantes em `painel/src/components/layout/nav-items.ts`**

Abra o arquivo e remova a propriedade `comingSoon: true` das entradas cujo `href` é `/base-conhecimento` e `/configuracoes` (as únicas que ainda restam — `/conversas`, `/templates` e `/agenda` já foram corrigidas no sub-projeto anterior). Depois desta mudança, nenhum item da sidebar deve ter `comingSoon: true`.

- [ ] **Step 3: Editar `painel/README.md`**

Na seção "## Status", remova a menção às telas "em breve" restantes (Base de Conhecimento, Configurações) — todas as 6 telas pós-login agora têm funcionalidade real (mockada). Ajuste a frase para refletir isso (ex.: "Todas as telas do painel têm funcionalidade real (mockada); nenhuma integração real com o `/server`, WhatsApp ou Google Calendar foi feita ainda"). Remova também o item de checklist sobre clicar em itens "em breve" da sidebar, já que não sobra nenhum.

Adicione ao final da lista "Checklist de verificação manual" estes dois itens:

```markdown
- [ ] `/base-conhecimento`: criar um novo item preenchendo título, conteúdo
      e tags mostra o card na lista com as tags como badges; editar um
      item existente abre o formulário pré-preenchido; excluir pede
      confirmação antes de remover.
- [ ] `/configuracoes`: alterar o nome da clínica, tipo, tom de voz,
      regras de agendamento e desligar/ligar um dia da semana funciona;
      clicar em "Salvar alterações" mostra um toast de confirmação.
```

- [ ] **Step 4: Commit**

```bash
git add painel/src/components/layout/nav-items.ts painel/README.md
git commit -m "docs: document base de conhecimento and configuracoes screens status, remove remaining coming-soon flags"
```
