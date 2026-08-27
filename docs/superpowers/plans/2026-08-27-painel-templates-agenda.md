# Painel do Dono — Telas de Templates e Agenda Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar as telas de Templates (lista de templates aprovados pela Meta + envio mockado para reabrir conversa) e Agenda (grade mensal de calendário com agendamentos mockados e navegação entre meses), substituindo os placeholders "em breve" existentes.

**Architecture:** Duas telas independentes que compartilham a infraestrutura de `Dialog`/toast recém-adicionada. Templates é majoritariamente estática (lista + um modal de envio). Agenda tem um componente orquestrador client-side (`CalendarioMensal`) que gera os dados mockados só após o mount (mesma lição aplicada na tela de Conversas, para evitar timestamps congelados no build).

**Tech Stack:** Next.js 16 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui (`Dialog`, `Select` — novos nesta etapa), `sonner` (toast, novo nesta etapa), lucide-react, pnpm.

**Spec:** `docs/superpowers/specs/2026-08-27-painel-templates-agenda-design.md`

## Global Constraints

- Sem integração real — Templates e Agenda usam dados mockados, sem conexão ao `/server`, à API da Meta ou ao Google Calendar.
- Dados mockados que dependem do relógio (agendamentos, cuja data é relativa a "hoje") devem ser gerados só no cliente, via `useEffect`, nunca como `const` estática calculada em um Server Component estático — lição já aplicada na tela de Conversas (revisão final encontrou timestamps congelados no build). Dados que não dependem do relógio (templates, leads elegíveis) podem continuar como `const` estática.
- Componentes shadcn deste projeto usam `@base-ui/react`, não Radix — qualquer prop `asChild` de exemplos vira `render` (padrão já usado no `Sheet` da Fundação).
- Toast via `sonner`, adicionado pelo próprio CLI do shadcn (`shadcn add sonner`), com `<Toaster />` renderizado no layout raiz.
- Sem testes automatizados — verificação via `pnpm build` (typecheck) + checagem manual, mesmo padrão dos sub-projetos anteriores do painel.

---

### Task 1: Infraestrutura de Dialog/Select/Toast e dados mockados de Templates

**Files:**
- Create: `painel/src/components/ui/dialog.tsx` (gerado pelo shadcn CLI)
- Create: `painel/src/components/ui/select.tsx` (gerado pelo shadcn CLI)
- Create: `painel/src/components/ui/sonner.tsx` (gerado pelo shadcn CLI)
- Modify: `painel/src/app/layout.tsx` (adiciona `<Toaster />`)
- Create: `painel/src/lib/mock-data/templates.ts`

**Interfaces:**
- Produces: componentes `Dialog`/`DialogContent`/`DialogDescription`/`DialogFooter`/`DialogHeader`/`DialogTitle`/`DialogTrigger` de `@/components/ui/dialog`; `Select`/`SelectContent`/`SelectItem`/`SelectTrigger`/`SelectValue` de `@/components/ui/select`; `toast` de `sonner`; tipos `Template`/`LeadElegivel` e constantes `TEMPLATES`/`LEADS_JANELA_EXPIRADA` de `@/lib/mock-data/templates` — consumidos pela Task 2.

- [ ] **Step 1: Adicionar os componentes shadcn**

```bash
cd painel
pnpm dlx shadcn@latest add dialog select sonner --yes
```

- [ ] **Step 2: Modificar `painel/src/app/layout.tsx` para renderizar o `Toaster`**

Abra o arquivo (deve estar assim, do estado atual da Fundação):

```tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono, Permanent_Marker } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const permanentMarker = Permanent_Marker({
  weight: "400",
  variable: "--font-permanent-marker",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Duplla — Painel do Dono",
  description: "Painel de gestão do atendimento via WhatsApp",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${permanentMarker.variable} font-sans antialiased`}
      >
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
```

Substitua por completo (adiciona o import de `Toaster` e o renderiza dentro do `ThemeProvider`, depois de `children`):

```tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono, Permanent_Marker } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const permanentMarker = Permanent_Marker({
  weight: "400",
  variable: "--font-permanent-marker",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Duplla — Painel do Dono",
  description: "Painel de gestão do atendimento via WhatsApp",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${permanentMarker.variable} font-sans antialiased`}
      >
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
```

Se o `layout.tsx` real estiver diferente do trecho "antes" mostrado acima (por alguma mudança não documentada), aplique a mesma intenção — adicionar o import de `Toaster` de `@/components/ui/sonner` e renderizar `<Toaster />` dentro do `ThemeProvider` — no arquivo real, em vez de sobrescrever cegamente.

- [ ] **Step 3: Criar `painel/src/lib/mock-data/templates.ts`**

```ts
export interface Template {
  id: string;
  nome: string;
  categoria: string;
  texto: string;
}

export const TEMPLATES: Template[] = [
  {
    id: "1",
    nome: "Reengajamento 24h",
    categoria: "Reengajamento",
    texto:
      "Oi {{nome}}! Notamos que sua conversa com a clínica ficou parada. Ainda podemos te ajudar com sua dúvida?",
  },
  {
    id: "2",
    nome: "Confirmação de agendamento",
    categoria: "Agendamento",
    texto:
      "Olá {{nome}}, confirmando seu horário na {{clinica}} para {{data}} às {{hora}}. Podemos contar com você?",
  },
  {
    id: "3",
    nome: "Lembrete de retorno",
    categoria: "Retorno",
    texto:
      "Oi {{nome}}! Já faz um tempo desde sua última visita. Que tal agendar um retorno para manter seu tratamento em dia?",
  },
  {
    id: "4",
    nome: "Promoção sazonal",
    categoria: "Marketing",
    texto:
      "{{nome}}, temos uma condição especial este mês para clareamento dental. Quer saber mais?",
  },
];

export interface LeadElegivel {
  id: string;
  nome: string;
  telefone: string;
}

export const LEADS_JANELA_EXPIRADA: LeadElegivel[] = [
  { id: "10", nome: "Bruno Ferreira", telefone: "+55 11 99876-5432" },
  { id: "11", nome: "Larissa Prado", telefone: "+55 21 98765-4321" },
  { id: "12", nome: "Diego Martins", telefone: "+55 41 91234-9876" },
];
```

- [ ] **Step 4: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/ui/dialog.tsx painel/src/components/ui/select.tsx painel/src/components/ui/sonner.tsx "painel/src/app/layout.tsx" painel/src/lib/mock-data/templates.ts painel/package.json painel/pnpm-lock.yaml
git commit -m "feat: add dialog/select/toast infrastructure and templates mock data"
```

---

### Task 2: Tela de Templates (lista + envio mockado)

**Files:**
- Create: `painel/src/components/templates/send-template-dialog.tsx`
- Modify: `painel/src/app/(painel)/templates/page.tsx` (substitui o placeholder "em breve" da Fundação)

**Interfaces:**
- Consumes: `Dialog`/`Select`/`toast` (Task 1); `TEMPLATES`/`LEADS_JANELA_EXPIRADA`/`Template` de `@/lib/mock-data/templates` (Task 1); `Button`/`Card` já existentes desde a Fundação.
- Produces: `SendTemplateDialog({ template })` — botão + modal completo de envio.

- [ ] **Step 1: Criar `painel/src/components/templates/send-template-dialog.tsx`**

```tsx
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LEADS_JANELA_EXPIRADA, type Template } from "@/lib/mock-data/templates";

export function SendTemplateDialog({ template }: { template: Template }) {
  const [open, setOpen] = useState(false);
  const [leadId, setLeadId] = useState("");

  function handleConfirmar() {
    const lead = LEADS_JANELA_EXPIRADA.find((item) => item.id === leadId);
    if (!lead) return;
    toast.success(`Template enviado para ${lead.nome}`);
    setOpen(false);
    setLeadId("");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Enviar template</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar &quot;{template.nome}&quot;</DialogTitle>
          <DialogDescription>
            Escolha um lead com conversa fechada há mais de 24h para reabrir com este
            template.
          </DialogDescription>
        </DialogHeader>
        <Select value={leadId} onValueChange={setLeadId}>
          <SelectTrigger>
            <SelectValue placeholder="Selecione um lead" />
          </SelectTrigger>
          <SelectContent>
            {LEADS_JANELA_EXPIRADA.map((lead) => (
              <SelectItem key={lead.id} value={lead.id}>
                {lead.nome} — {lead.telefone}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button onClick={handleConfirmar} disabled={!leadId}>
            Confirmar envio
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

Depois de criar o arquivo, confira o `DialogTrigger` gerado em `painel/src/components/ui/dialog.tsx` (Task 1): se ele usa `asChild` em vez de `render` como prop para customizar o elemento filho, ajuste a chamada acima de `render={<Button size="sm" />}` para `asChild` envolvendo o `Button` como children, seguindo o padrão real do componente gerado (o `pnpm build` do Step 3 vai acusar qualquer incompatibilidade de tipo que você não ajustar).

- [ ] **Step 2: Substituir `painel/src/app/(painel)/templates/page.tsx` por completo**

```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SendTemplateDialog } from "@/components/templates/send-template-dialog";
import { TEMPLATES } from "@/lib/mock-data/templates";

export default function TemplatesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Templates</h1>
        <p className="text-sm text-muted-foreground">
          Templates aprovados pela Meta para reabrir conversas encerradas
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {TEMPLATES.map((template) => (
          <Card key={template.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                {template.nome}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {template.categoria}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">{template.texto}</p>
              <SendTemplateDialog template={template} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Verificar o build**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Verificar a rota e o fluxo de envio**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/templates
kill %1
```

Esperado: `200` (ajuste a porta se `3000` estiver ocupada). A verificação visual do modal/toast fica para a checagem manual da Task 6.

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/templates/send-template-dialog.tsx "painel/src/app/(painel)/templates/page.tsx"
git commit -m "feat: add templates screen with mocked send dialog"
```

---

### Task 3: Dados mockados e utilitários de calendário da Agenda

**Files:**
- Create: `painel/src/lib/mock-data/agendamentos.ts`
- Create: `painel/src/components/agenda/calendario-utils.ts`

**Interfaces:**
- Produces: tipo `Agendamento` e função `getAgendamentosMock(): Agendamento[]` de `@/lib/mock-data/agendamentos`; funções `getDiasDaGrade(mesReferencia: Date): Date[]`, `formatarChaveDia(data: Date): string`, `agruparPorDia(agendamentos: Agendamento[]): Map<string, Agendamento[]>` de `./calendario-utils` — consumidas pelas Tasks 4-5.

- [ ] **Step 1: Criar `painel/src/lib/mock-data/agendamentos.ts`**

```ts
export interface Agendamento {
  id: string;
  leadNome: string;
  servico: string;
  dataHora: string;
}

function dataRelativa(diasOffset: number, hora: number, minuto = 0): string {
  const base = new Date();
  base.setDate(base.getDate() + diasOffset);
  base.setHours(hora, minuto, 0, 0);
  return base.toISOString();
}

export function getAgendamentosMock(): Agendamento[] {
  return [
    {
      id: "1",
      leadNome: "Marina Costa",
      servico: "Clareamento dental",
      dataHora: dataRelativa(-2, 14),
    },
    {
      id: "2",
      leadNome: "Rafael Nunes",
      servico: "Avaliação odontológica",
      dataHora: dataRelativa(0, 9),
    },
    {
      id: "3",
      leadNome: "Juliana Alves",
      servico: "Harmonização facial",
      dataHora: dataRelativa(0, 15, 30),
    },
    {
      id: "4",
      leadNome: "Pedro Menezes",
      servico: "Limpeza de pele",
      dataHora: dataRelativa(1, 10),
    },
    {
      id: "5",
      leadNome: "Camila Duarte",
      servico: "Consulta de retorno",
      dataHora: dataRelativa(3, 11),
    },
    {
      id: "6",
      leadNome: "Bruno Ferreira",
      servico: "Extração de siso",
      dataHora: dataRelativa(3, 16),
    },
    {
      id: "7",
      leadNome: "Larissa Prado",
      servico: "Botox",
      dataHora: dataRelativa(5, 13),
    },
    {
      id: "8",
      leadNome: "Diego Martins",
      servico: "Canal",
      dataHora: dataRelativa(10, 9, 30),
    },
    {
      id: "9",
      leadNome: "Ana Beatriz",
      servico: "Implante",
      dataHora: dataRelativa(10, 14),
    },
    {
      id: "10",
      leadNome: "Felipe Rocha",
      servico: "Preenchimento labial",
      dataHora: dataRelativa(35, 10),
    },
  ];
}
```

- [ ] **Step 2: Criar `painel/src/components/agenda/calendario-utils.ts`**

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

export function agruparPorDia(agendamentos: Agendamento[]): Map<string, Agendamento[]> {
  const grupos = new Map<string, Agendamento[]>();
  for (const agendamento of agendamentos) {
    const chave = formatarChaveDia(new Date(agendamento.dataHora));
    const lista = grupos.get(chave) ?? [];
    lista.push(agendamento);
    grupos.set(chave, lista);
  }
  return grupos;
}
```

Note que `formatarChaveDia` usa `getFullYear()`/`getMonth()`/`getDate()` (hora local), não `toISOString()` — isso é intencional, para evitar que agendamentos perto da meia-noite caiam no dia errado por causa da conversão para UTC. Mantenha essa implementação exatamente assim.

- [ ] **Step 3: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros (nenhum destes arquivos é usado em página ainda, mas devem compilar isoladamente).

- [ ] **Step 4: Commit**

```bash
cd .. && git add painel/src/lib/mock-data/agendamentos.ts painel/src/components/agenda/calendario-utils.ts
git commit -m "feat: add agendamentos mock data and calendar grid utilities"
```

---

### Task 4: Componentes de apresentação da Agenda (célula do dia, detalhe do dia)

**Files:**
- Create: `painel/src/components/agenda/dia-celula.tsx`
- Create: `painel/src/components/agenda/dia-detalhe-dialog.tsx`

**Interfaces:**
- Consumes: `Agendamento` de `@/lib/mock-data/agendamentos` (Task 3); `Dialog`/`DialogContent`/`DialogHeader`/`DialogTitle` de `@/components/ui/dialog` (Task 1); `cn()` de `@/lib/utils`.
- Produces: `DiaCelula({ data, mesReferencia, agendamentosDoDia, onAbrirDetalhe })`, `DiaDetalheDialog({ data, agendamentos, onFechar })` — consumidos pela Task 5.

- [ ] **Step 1: Criar `painel/src/components/agenda/dia-celula.tsx`**

```tsx
"use client";

import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/mock-data/agendamentos";

interface DiaCelulaProps {
  data: Date;
  mesReferencia: Date;
  agendamentosDoDia: Agendamento[];
  onAbrirDetalhe: (data: Date) => void;
}

function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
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
            className="truncate rounded bg-brand-magenta/10 px-1.5 py-0.5 text-[10px] font-medium text-brand-magenta"
          >
            {formatarHorario(agendamento.dataHora)} {agendamento.leadNome}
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

- [ ] **Step 2: Criar `painel/src/components/agenda/dia-detalhe-dialog.tsx`**

```tsx
"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Agendamento } from "@/lib/mock-data/agendamentos";

function formatarHorario(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function formatarData(data: Date): string {
  return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

interface DiaDetalheDialogProps {
  data: Date | null;
  agendamentos: Agendamento[];
  onFechar: () => void;
}

export function DiaDetalheDialog({ data, agendamentos, onFechar }: DiaDetalheDialogProps) {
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
                className="flex items-center justify-between rounded-md border p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{agendamento.leadNome}</p>
                  <p className="text-muted-foreground">{agendamento.servico}</p>
                </div>
                <span className="font-medium text-brand-magenta">
                  {formatarHorario(agendamento.dataHora)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Verificar o typecheck**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Commit**

```bash
cd .. && git add painel/src/components/agenda/dia-celula.tsx painel/src/components/agenda/dia-detalhe-dialog.tsx
git commit -m "feat: add day cell and day detail dialog components for agenda"
```

---

### Task 5: Orquestração da Agenda (CalendarioMensal) e página real

**Files:**
- Create: `painel/src/components/agenda/calendario-mensal.tsx`
- Modify: `painel/src/app/(painel)/agenda/page.tsx` (substitui o placeholder "em breve" da Fundação)

**Interfaces:**
- Consumes: `DiaCelula`, `DiaDetalheDialog` (Task 4); `getDiasDaGrade`, `formatarChaveDia`, `agruparPorDia` (Task 3); `getAgendamentosMock`/`Agendamento` de `@/lib/mock-data/agendamentos` (Task 3); `Button` já existente.
- Produces: `CalendarioMensal` — ponto de entrada usado pela página `/agenda`.

- [ ] **Step 1: Criar `painel/src/components/agenda/calendario-mensal.tsx`**

```tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiaCelula } from "./dia-celula";
import { DiaDetalheDialog } from "./dia-detalhe-dialog";
import { agruparPorDia, formatarChaveDia, getDiasDaGrade } from "./calendario-utils";
import { getAgendamentosMock, type Agendamento } from "@/lib/mock-data/agendamentos";

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function inicioDoMes(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), 1);
}

export function CalendarioMensal() {
  const [agendamentos, setAgendamentos] = useState<Agendamento[] | null>(null);
  const [mesReferencia, setMesReferencia] = useState(() => inicioDoMes(new Date()));
  const [diaSelecionado, setDiaSelecionado] = useState<Date | null>(null);

  useEffect(() => {
    setAgendamentos(getAgendamentosMock());
  }, []);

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
      />
    </div>
  );
}
```

- [ ] **Step 2: Substituir `painel/src/app/(painel)/agenda/page.tsx` por completo**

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

- [ ] **Step 3: Verificar o build**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Verificar a rota**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/agenda
kill %1
```

Esperado: `200` (ajuste a porta se `3000` estiver ocupada).

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/components/agenda/calendario-mensal.tsx "painel/src/app/(painel)/agenda/page.tsx"
git commit -m "feat: wire up agenda page with monthly calendar orchestration"
```

---

### Task 6: Verificação final e atualização do README

**Files:**
- Modify: `painel/README.md`

**Interfaces:** Nenhuma — tarefa de documentação e verificação, sem novo código de produto.

- [ ] **Step 1: Rodar o build final**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros — confirma que as 5 tarefas anteriores continuam funcionando juntas.

- [ ] **Step 2: Editar `painel/README.md`**

Na seção "## Status", remova "Templates" e "Agenda" da lista de telas "em breve" (deixando só as que ainda restam: Base de Conhecimento e Configurações). Adicione ao final da lista "Checklist de verificação manual" estes dois itens:

```markdown
- [ ] `/templates`: lista de templates aparece; clicar em "Enviar template"
      abre um modal com seletor de lead; confirmar o envio mostra um toast
      de sucesso e fecha o modal.
- [ ] `/agenda`: grade mensal aparece com o dia de hoje destacado em
      magenta; navegar para o mês seguinte e anterior funciona; clicar
      num dia com agendamentos (ou em "+N mais") abre um modal com a
      lista completa daquele dia; o botão "Hoje" volta para o mês atual.
```

Ajuste também o item de checklist existente sobre os itens "em breve" da sidebar, removendo "Templates" e "Agenda" dessa lista (devem restar só Base de Conhecimento e Configurações).

- [ ] **Step 3: Commit**

```bash
git add painel/README.md
git commit -m "docs: document templates and agenda screens status and manual verification checklist"
```
