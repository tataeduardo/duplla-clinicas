# Painel do Dono — Fundação + Login + Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the Painel do Dono as an independent Next.js app with the Duplla design system (cores, tipografia, tema claro/escuro), o shell de navegação compartilhado (sidebar/topbar) com os 6 itens do produto pós-login, e as telas de Login e Dashboard totalmente funcionais com dados mockados.

**Architecture:** `painel/` é um app Next.js 15 (App Router) + TypeScript, independente do `/server`, usando shadcn/ui para componentes de base, Magic UI (via CLI compatível com shadcn) para o efeito visual da tela de login, `next-themes` para o tema, e Recharts para o gráfico de funil. As 5 telas fora de escopo (Templates, Agenda, Base de Conhecimento, Configurações) e Conversas (funcionalidade real vem depois) recebem uma página "em breve" compartilhada, para que a navegação completa já exista.

**Tech Stack:** Next.js 15 (App Router) + TypeScript, pnpm, Tailwind CSS v4, shadcn/ui, next-themes, lucide-react, Recharts, Magic UI (componente `Meteors` via CLI).

**Spec:** `docs/superpowers/specs/2026-08-27-painel-fundacao-design.md`

## Global Constraints

- `painel/` é um app Next.js independente — sem dependência do `/server` nem workspace compartilhado nesta etapa.
- Cor de marca: `#FF1694` (magenta), token CSS `--brand-magenta` / utilitário Tailwind `bg-brand-magenta` / `text-brand-magenta`.
- Tipografia funcional: Geist (já vem por padrão do `create-next-app`). Tipografia de destaque: Permanent Marker (Google Fonts) — **apenas** no wordmark "duplla", nunca em tabelas/dados/textos longos.
- Suporte a tema claro/escuro via `next-themes`, classe `dark` no `<html>`.
- Sidebar lista os 6 itens de navegação pós-login do produto (Login não é um item de sidebar); só o Dashboard tem conteúdo real nesta etapa — os outros 5 (Conversas incluído) levam a uma tela "em breve" compartilhada.
- Dados mockados em `painel/src/lib/mock-data/`, com formas pensadas para bater com o schema do backend (`leads`, `agendamentos`, `conversas` — ver `db/migrations/0001_init.sql`).
- Sem testes automatizados nesta etapa — verificação via `pnpm build` (typecheck + build) e checagem manual visual (documentada para o usuário rodar).
- Todo componente de base vem do shadcn/ui via CLI; o efeito de destaque da tela de login vem do Magic UI via CLI compatível com shadcn.
- Logo fonte: `Logo duplla/logo final.png` (raiz do repo).

---

### Task 1: Scaffold do app Next.js

**Files:**
- Create: `painel/` (app Next.js completo, gerado pelo `create-next-app`)

**Interfaces:**
- Produces: projeto Next.js rodável em `painel/` com scripts `dev`/`build`/`start`/`lint`, estrutura `src/app/`, import alias `@/*`.

- [ ] **Step 1: Rodar o scaffold do Next.js**

Rode a partir da raiz do repo (`C:\Users\55219\OneDrive\Área de Trabalho\duplla-clinicas`):

```bash
pnpm create next-app@latest painel --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --yes
```

Nota: `painel/` já contém um `README.md` (placeholder). O `create-next-app` moderno tolera alguns arquivos pré-existentes conhecidos (README.md, .git, .gitignore, etc.) num diretório "vazio". Se o comando recusar por causa disso, mova `painel/README.md` para `painel/README.md.bak`, rode o comando de novo, e depois apague o `.bak` (o conteúdo real do README vem na Task 6).

- [ ] **Step 2: Verificar que o build funciona**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros (`✓ Compiled successfully`).

- [ ] **Step 3: Verificar que o servidor de dev sobe**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
```

Esperado: `200`. Pare o servidor depois (`kill %1` ou equivalente) — não deixe processo em segundo plano ao terminar a tarefa.

- [ ] **Step 4: Commit**

```bash
cd .. && git add painel/
git commit -m "chore: scaffold painel as a standalone next.js app"
```

---

### Task 2: Design system — shadcn/ui, next-themes, fontes, cor de marca

**Files:**
- Modify: `painel/src/app/globals.css` (gerado pelo shadcn init, depois editado)
- Modify: `painel/src/app/layout.tsx` (conteúdo completo substituído)
- Create: `painel/src/components/theme-provider.tsx`
- Create: `painel/components.json` (gerado pelo shadcn init)
- Create: `painel/src/lib/utils.ts` (gerado pelo shadcn init)
- Create: `painel/src/components/ui/button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `sheet.tsx` (gerados pelo shadcn CLI)

**Interfaces:**
- Consumes: projeto Next.js da Task 1.
- Produces: utilitários Tailwind `bg-brand-magenta`, `text-brand-magenta`, `bg-brand-magenta/10` (opacidade), `text-brand-magenta-foreground`, `font-marker`; componente `ThemeProvider` exportado de `@/components/theme-provider`; componentes shadcn `Button`, `Card`/`CardHeader`/`CardTitle`/`CardContent`, `Input`, `Label`, `Sheet`/`SheetContent`/`SheetHeader`/`SheetTitle`/`SheetTrigger` em `@/components/ui/*` — consumidos pelas Tasks 3-5.

- [ ] **Step 1: Inicializar o shadcn/ui**

```bash
cd painel
pnpm dlx shadcn@latest init --yes --defaults
```

Isso gera `components.json`, `src/lib/utils.ts` (com a função `cn()`), e reescreve `src/app/globals.css` com um tema baseado em variáveis CSS (blocos `:root`, `.dark`, e `@theme inline`).

- [ ] **Step 2: Adicionar os componentes base**

```bash
pnpm dlx shadcn@latest add button card input label sheet --yes
```

- [ ] **Step 3: Instalar next-themes**

```bash
pnpm add next-themes
```

- [ ] **Step 4: Editar `src/app/globals.css` para a cor de marca**

Abra o arquivo. Localize o bloco `:root { ... }` e o bloco `.dark { ... }` (ambos contêm variáveis como `--background`, `--foreground`, `--primary`, `--primary-foreground`). Em **ambos os blocos**:

1. Mude o valor de `--primary` para `#FF1694`.
2. Mude o valor de `--primary-foreground` para `#ffffff`.
3. Logo depois da linha de `--primary-foreground`, adicione duas linhas novas:
   ```css
   --brand-magenta: #FF1694;
   --brand-magenta-foreground: #ffffff;
   ```

Depois, localize o bloco `@theme inline { ... }` (mapeia as variáveis CSS para chaves do tema do Tailwind) e adicione estas três linhas dentro dele:

```css
--color-brand-magenta: var(--brand-magenta);
--color-brand-magenta-foreground: var(--brand-magenta-foreground);
--font-marker: var(--font-permanent-marker);
```

- [ ] **Step 5: Criar `src/components/theme-provider.tsx`**

```tsx
"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ThemeProviderProps } from "next-themes";

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
```

- [ ] **Step 6: Substituir `src/app/layout.tsx` por completo**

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

- [ ] **Step 7: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros de tipo.

- [ ] **Step 8: Verificar que o servidor sobe**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
kill %1
```

Esperado: `200` (ainda é a página padrão do Next.js — o redirect para `/login` vem na Task 3).

- [ ] **Step 9: Commit**

```bash
cd .. && git add painel/
git commit -m "feat: set up shadcn/ui, next-themes, fonts and brand color tokens"
```

---

### Task 3: Shell de navegação (sidebar, topbar, tema, telas "em breve")

**Files:**
- Create: `painel/src/components/layout/nav-items.ts`
- Create: `painel/src/components/layout/nav-links.tsx`
- Create: `painel/src/components/layout/brand-mark.tsx`
- Create: `painel/src/components/layout/sidebar.tsx`
- Create: `painel/src/components/layout/mobile-nav.tsx`
- Create: `painel/src/components/layout/theme-toggle.tsx`
- Create: `painel/src/components/layout/topbar.tsx`
- Create: `painel/src/components/layout/coming-soon.tsx`
- Create: `painel/src/app/(painel)/layout.tsx`
- Create: `painel/src/app/(painel)/dashboard/page.tsx` (placeholder — conteúdo real na Task 4)
- Create: `painel/src/app/(painel)/conversas/page.tsx`
- Create: `painel/src/app/(painel)/templates/page.tsx`
- Create: `painel/src/app/(painel)/agenda/page.tsx`
- Create: `painel/src/app/(painel)/base-conhecimento/page.tsx`
- Create: `painel/src/app/(painel)/configuracoes/page.tsx`
- Modify: `painel/src/app/page.tsx` (conteúdo completo substituído — redireciona para `/login`)
- Create: `painel/src/app/icon.png` (cópia da logo, usada como favicon pelo App Router)

**Interfaces:**
- Consumes: `Button`, `Sheet`/`SheetContent`/`SheetHeader`/`SheetTitle`/`SheetTrigger` de `@/components/ui/*` (Task 2); utilitários `bg-brand-magenta`, `text-brand-magenta`, `font-marker` (Task 2); `cn()` de `@/lib/utils` (Task 2).
- Produces: `NAV_ITEMS` e tipo `NavItem` exportados de `@/components/layout/nav-items`; componente `ComingSoon({ title })` exportado de `@/components/layout/coming-soon` — reusado pelas 5 páginas placeholder.

- [ ] **Step 1: Copiar a logo para o favicon**

```bash
cp "../Logo duplla/logo final.png" "src/app/icon.png"
```

(rode a partir de `painel/`)

- [ ] **Step 2: Criar `src/components/layout/nav-items.ts`**

```ts
import type { ComponentType } from "react";
import {
  BookOpen,
  Calendar,
  LayoutDashboard,
  MessageCircle,
  Settings,
  Sparkles,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  comingSoon?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/conversas", label: "Conversas", icon: MessageCircle, comingSoon: true },
  { href: "/templates", label: "Templates", icon: Sparkles, comingSoon: true },
  { href: "/agenda", label: "Agenda", icon: Calendar, comingSoon: true },
  {
    href: "/base-conhecimento",
    label: "Base de Conhecimento",
    icon: BookOpen,
    comingSoon: true,
  },
  { href: "/configuracoes", label: "Configurações", icon: Settings, comingSoon: true },
];
```

- [ ] **Step 3: Criar `src/components/layout/nav-links.tsx`**

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./nav-items";

export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex-1 space-y-1 p-3">
      {NAV_ITEMS.map((item) => {
        const isActive = pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-brand-magenta/10 text-brand-magenta"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span className="flex items-center gap-2">
              <Icon className="h-4 w-4" />
              {item.label}
            </span>
            {item.comingSoon && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                em breve
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 4: Criar `src/components/layout/brand-mark.tsx`**

```tsx
export function BrandMark() {
  return (
    <div className="flex items-center rounded bg-brand-magenta px-2 py-1">
      <span className="font-marker text-xl leading-none text-brand-magenta-foreground">
        duplla
      </span>
    </div>
  );
}
```

- [ ] **Step 5: Criar `src/components/layout/sidebar.tsx`**

```tsx
import { BrandMark } from "./brand-mark";
import { NavLinks } from "./nav-links";

export function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r bg-background md:flex">
      <div className="flex h-16 items-center gap-2 border-b px-4">
        <BrandMark />
      </div>
      <NavLinks />
    </aside>
  );
}
```

- [ ] **Step 6: Criar `src/components/layout/mobile-nav.tsx`**

```tsx
"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { BrandMark } from "./brand-mark";
import { NavLinks } from "./nav-links";

export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-64 p-0">
        <SheetHeader className="h-16 justify-center border-b px-4">
          <SheetTitle asChild>
            <BrandMark />
          </SheetTitle>
        </SheetHeader>
        <NavLinks onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
```

Se o `SheetTitle asChild` não aceitar um `<div>` como filho direto sem erro de tipo (a API do shadcn `Sheet` é baseada em Radix Dialog, que espera um elemento focável/semântico), troque por `<SheetTitle className="text-left">` envolvendo o `<BrandMark />` sem `asChild`, mantendo o resultado visual equivalente.

- [ ] **Step 7: Criar `src/components/layout/theme-toggle.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button variant="ghost" size="icon" className="relative" aria-label="Alternar tema" disabled>
        <Sun className="h-5 w-5" />
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative"
      aria-label="Alternar tema"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      <Sun className="h-5 w-5 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
      <Moon className="absolute h-5 w-5 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
    </Button>
  );
}
```

- [ ] **Step 8: Criar `src/components/layout/topbar.tsx`**

```tsx
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between border-b bg-background px-4 md:px-6">
      <MobileNav />
      <div className="hidden md:block" />
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <div className="flex items-center gap-2 rounded-full border px-3 py-1.5">
          <div className="h-6 w-6 rounded-full bg-brand-magenta/20" />
          <span className="text-sm font-medium">Clínica Sorriso</span>
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 9: Criar `src/components/layout/coming-soon.tsx`**

```tsx
import { Sparkles } from "lucide-react";

export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-magenta/10">
        <Sparkles className="h-6 w-6 text-brand-magenta" />
      </div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Essa funcionalidade está em construção e chega em breve.
      </p>
    </div>
  );
}
```

- [ ] **Step 10: Criar `src/app/(painel)/layout.tsx`**

```tsx
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";

export default function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex flex-1 flex-col">
        <Topbar />
        <main className="flex-1 bg-muted/30 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
```

- [ ] **Step 11: Criar a página placeholder do dashboard**

`src/app/(painel)/dashboard/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function DashboardPage() {
  return <ComingSoon title="Dashboard" />;
}
```

(este conteúdo é substituído pelo real na Task 4)

- [ ] **Step 12: Criar as 5 páginas "em breve"**

`src/app/(painel)/conversas/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function ConversasPage() {
  return <ComingSoon title="Conversas" />;
}
```

`src/app/(painel)/templates/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function TemplatesPage() {
  return <ComingSoon title="Templates" />;
}
```

`src/app/(painel)/agenda/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function AgendaPage() {
  return <ComingSoon title="Agenda" />;
}
```

`src/app/(painel)/base-conhecimento/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function BaseConhecimentoPage() {
  return <ComingSoon title="Base de Conhecimento" />;
}
```

`src/app/(painel)/configuracoes/page.tsx`:

```tsx
import { ComingSoon } from "@/components/layout/coming-soon";

export default function ConfiguracoesPage() {
  return <ComingSoon title="Configurações" />;
}
```

- [ ] **Step 13: Substituir `src/app/page.tsx` por completo**

```tsx
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/login");
}
```

- [ ] **Step 14: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 15: Verificar as rotas**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "root: %{http_code}\n" http://localhost:3000/
for route in dashboard conversas templates agenda base-conhecimento configuracoes; do
  curl -s -o /dev/null -w "$route: %{http_code}\n" http://localhost:3000/$route
done
kill %1
```

Esperado: `root: 307` (redirect — `/login` ainda não existe, isso é esperado até a Task 5) e `200` para todas as outras 6 rotas.

- [ ] **Step 16: Commit**

```bash
cd .. && git add painel/
git commit -m "feat: add painel navigation shell with sidebar, topbar and coming-soon pages"
```

---

### Task 4: Dashboard com dados mockados

**Files:**
- Create: `painel/src/lib/mock-data/dashboard.ts`
- Create: `painel/src/components/dashboard/summary-card.tsx`
- Create: `painel/src/components/dashboard/sales-funnel.tsx`
- Modify: `painel/src/app/(painel)/dashboard/page.tsx` (substitui o placeholder da Task 3)

**Interfaces:**
- Consumes: `Card`/`CardHeader`/`CardTitle`/`CardContent` de `@/components/ui/card` (Task 2); `cn()` de `@/lib/utils` (Task 2).
- Produces: `SummaryMetric`/`SUMMARY_METRICS` e `FunnelStage`/`SALES_FUNNEL` exportados de `@/lib/mock-data/dashboard`; componentes `SummaryCard({ metric, icon })` e `SalesFunnel({ data })`.

- [ ] **Step 1: Instalar o Recharts**

```bash
cd painel && pnpm add recharts
```

- [ ] **Step 2: Criar `src/lib/mock-data/dashboard.ts`**

```ts
export interface SummaryMetric {
  label: string;
  value: string;
  trend: {
    direction: "up" | "down";
    value: string;
  };
}

export const SUMMARY_METRICS: SummaryMetric[] = [
  {
    label: "Conversas ativas",
    value: "18",
    trend: { direction: "up", value: "+12%" },
  },
  {
    label: "Agendamentos do dia",
    value: "7",
    trend: { direction: "up", value: "+3%" },
  },
  {
    label: "Novos leads",
    value: "24",
    trend: { direction: "up", value: "+18%" },
  },
  {
    label: "Taxa de conversão",
    value: "32%",
    trend: { direction: "down", value: "-2%" },
  },
];

export interface FunnelStage {
  stage: string;
  value: number;
}

export const SALES_FUNNEL: FunnelStage[] = [
  { stage: "Novo", value: 120 },
  { stage: "Qualificado", value: 76 },
  { stage: "Agendado", value: 41 },
  { stage: "Atendido", value: 28 },
];
```

- [ ] **Step 3: Criar `src/components/dashboard/summary-card.tsx`**

```tsx
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { SummaryMetric } from "@/lib/mock-data/dashboard";

interface SummaryCardProps {
  metric: SummaryMetric;
  icon: LucideIcon;
}

export function SummaryCard({ metric, icon: Icon }: SummaryCardProps) {
  const isUp = metric.trend.direction === "up";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {metric.label}
        </CardTitle>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-magenta/10">
          <Icon className="h-4 w-4 text-brand-magenta" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold">{metric.value}</div>
        <div
          className={cn(
            "mt-1 flex items-center gap-1 text-xs font-medium",
            isUp ? "text-emerald-600" : "text-red-600",
          )}
        >
          {isUp ? (
            <ArrowUpRight className="h-3 w-3" />
          ) : (
            <ArrowDownRight className="h-3 w-3" />
          )}
          {metric.trend.value} vs. período anterior
        </div>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 4: Criar `src/components/dashboard/sales-funnel.tsx`**

```tsx
"use client";

import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import type { FunnelStage } from "@/lib/mock-data/dashboard";

const STAGE_COLORS = ["#e5e7eb", "#f9a8d4", "#f472b6", "#FF1694"];

export function SalesFunnel({ data }: { data: FunnelStage[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 8, right: 40, bottom: 8, left: 8 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="stage"
            width={120}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 13, fill: "#6b7280" }}
          />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={28}>
            <LabelList
              dataKey="value"
              position="right"
              style={{ fontSize: 13, fontWeight: 600, fill: "#6b7280" }}
            />
            {data.map((entry, index) => (
              <Cell
                key={entry.stage}
                fill={STAGE_COLORS[index] ?? STAGE_COLORS[STAGE_COLORS.length - 1]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 5: Substituir `src/app/(painel)/dashboard/page.tsx` por completo**

```tsx
import {
  CalendarCheck,
  MessageCircle,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { SalesFunnel } from "@/components/dashboard/sales-funnel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SALES_FUNNEL, SUMMARY_METRICS } from "@/lib/mock-data/dashboard";

const ICONS = [MessageCircle, CalendarCheck, UserPlus, TrendingUp];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral do atendimento da sua clínica
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SUMMARY_METRICS.map((metric, index) => (
          <SummaryCard key={metric.label} metric={metric} icon={ICONS[index]} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Funil de vendas</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesFunnel data={SALES_FUNNEL} />
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 6: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 7: Verificar a rota**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/dashboard
kill %1
```

Esperado: `200`.

- [ ] **Step 8: Commit**

```bash
cd .. && git add painel/
git commit -m "feat: build dashboard with mocked summary cards and sales funnel"
```

---

### Task 5: Tela de Login

**Files:**
- Create: `painel/src/components/magicui/meteors.tsx` (gerado pelo CLI do Magic UI)
- Create: `painel/src/components/login/login-hero.tsx`
- Create: `painel/src/components/login/login-form.tsx`
- Create: `painel/src/app/login/page.tsx`

**Interfaces:**
- Consumes: `Button`, `Input`, `Label` de `@/components/ui/*` (Task 2).
- Produces: rota `/login` — destino final do redirect criado em `src/app/page.tsx` (Task 3).

- [ ] **Step 1: Adicionar o componente Meteors do Magic UI**

```bash
cd painel
pnpm dlx shadcn@latest add "https://magicui.design/r/meteors.json" --yes
```

Depois de rodar, abra o arquivo gerado (deve ser `src/components/magicui/meteors.tsx`) e confira o nome do componente exportado e suas props (normalmente `Meteors({ number }: { number?: number })`). Se o nome do arquivo, o nome do componente exportado, ou o nome/tipo da prop for diferente do assumido no Step 2 abaixo, ajuste o import e o uso em `login-hero.tsx` de acordo com o que foi realmente gerado — o `pnpm build` no Step 5 vai acusar qualquer incompatibilidade de tipos.

Se o comando falhar (ex.: sem acesso à internet no ambiente de execução), reporte BLOCKED com o erro exato — não invente um componente substituto por conta própria.

- [ ] **Step 2: Criar `src/components/login/login-hero.tsx`**

```tsx
import { Meteors } from "@/components/magicui/meteors";

export function LoginHero() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-brand-magenta/20 via-background to-background" />
      <Meteors number={20} />
    </div>
  );
}
```

- [ ] **Step 3: Criar `src/components/login/login-form.tsx`**

```tsx
"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const router = useRouter();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push("/dashboard");
  }

  return (
    <div className="relative z-10 w-full max-w-sm rounded-2xl border border-white/20 bg-background/70 p-8 shadow-2xl backdrop-blur-md">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <div className="rounded bg-brand-magenta px-3 py-1.5">
          <span className="font-marker text-3xl leading-none text-brand-magenta-foreground">
            duplla
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Painel da sua clínica</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" placeholder="voce@clinica.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input id="password" type="password" placeholder="••••••••" required />
        </div>
        <Button
          type="submit"
          className="w-full bg-brand-magenta text-brand-magenta-foreground shadow-[0_0_24px_-4px] shadow-brand-magenta/60 transition-shadow hover:shadow-brand-magenta/80"
        >
          Entrar
        </Button>
      </form>
    </div>
  );
}
```

- [ ] **Step 4: Criar `src/app/login/page.tsx`**

```tsx
import { LoginForm } from "@/components/login/login-form";
import { LoginHero } from "@/components/login/login-hero";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4">
      <LoginHero />
      <LoginForm />
    </main>
  );
}
```

- [ ] **Step 5: Verificar o build**

```bash
pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 6: Verificar as rotas**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "login: %{http_code}\n" http://localhost:3000/login
curl -s -o /dev/null -w "root: %{http_code}\n" http://localhost:3000/
kill %1
```

Esperado: `login: 200`, `root: 307` (redireciona para `/login`, que agora existe de verdade).

- [ ] **Step 7: Commit**

```bash
cd .. && git add painel/
git commit -m "feat: add login screen with magic ui hero and mocked form"
```

---

### Task 6: Verificação final e README do painel

**Files:**
- Modify: `painel/README.md` (conteúdo completo substituído)

**Interfaces:** Nenhuma — tarefa de documentação e verificação, sem novo código de produto.

- [ ] **Step 1: Rodar o build final**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros — confirma que todas as 5 tarefas anteriores continuam funcionando juntas.

- [ ] **Step 2: Substituir `painel/README.md` por completo**

```markdown
# Painel do Dono

Frontend do Painel do Dono do "duplla-clinicas" — dashboard multi-tenant
onde a dona da clínica gerencia o atendimento via WhatsApp feito pelo
agente de IA.

## Status

Fundação + Login + Dashboard implementados com **dados mockados** (sem
conexão ao `/server` ainda). As demais telas (Conversas, Templates,
Agenda, Base de Conhecimento, Configurações) existem na navegação como
"em breve" — a funcionalidade real de cada uma vem em ciclos futuros.

## Rodando localmente

```bash
cd painel
pnpm install
pnpm dev
```

Abra http://localhost:3000 — redireciona para `/login`. Qualquer
e-mail/senha leva ao `/dashboard` (sem validação real ainda).

## Checklist de verificação manual

Depois de rodar `pnpm dev`, confira no navegador:

- [ ] `/login`: hero com efeito de fundo (Meteors) visível, card central
      legível, wordmark "duplla" em Permanent Marker, botão "Entrar" com
      leve glow no hover.
- [ ] Submeter o formulário de login navega para `/dashboard`.
- [ ] `/dashboard`: 4 cards de resumo, funil de vendas com barras
      decrescentes coloridas do cinza ao magenta.
- [ ] Clicar no ícone de sol/lua na topbar alterna entre tema claro e
      escuro em toda a tela (sidebar, cards, funil).
- [ ] Reduzir a largura da janela para mobile: a sidebar desaparece e um
      ícone de menu (☰) na topbar abre a navegação num painel lateral.
- [ ] Clicar nos itens "em breve" da sidebar (Conversas, Templates,
      Agenda, Base de Conhecimento, Configurações) navega para uma tela
      com a mensagem de "em construção", sem erro.

## Stack

Next.js 15 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui,
next-themes, Magic UI, Recharts, pnpm.
```

- [ ] **Step 3: Commit**

```bash
git add painel/README.md
git commit -m "docs: document painel setup, status and manual verification checklist"
```
