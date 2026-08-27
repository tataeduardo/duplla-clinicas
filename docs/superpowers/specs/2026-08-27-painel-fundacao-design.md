# Painel do Dono — Fundação + Login + Dashboard

## Contexto

O Painel do Dono é o frontend multi-tenant onde a dona da clínica gerencia
o atendimento via WhatsApp feito pelo agente de IA (SaaS "duplla-clinicas").
Hoje `/painel` é só um placeholder (ver `painel/README.md`). O escopo
completo do painel é grande (7 telas: Login, Dashboard, Conversas,
Templates, Agenda, Base de Conhecimento, Configurações) — grande demais
para um único ciclo spec → plano → implementação.

Este documento cobre o **primeiro sub-projeto**: a fundação (setup do
projeto, sistema de design, layout/navegação compartilhados) mais as duas
telas mais representativas visualmente — **Login** e **Dashboard**. As
demais 5 telas serão sub-projetos futuros, cada um com sua própria spec,
reaproveitando os padrões estabelecidos aqui.

Dados são mockados/estáticos nesta etapa — sem conexão ao `/server`. O
objetivo é o design e a estrutura de componentes.

## Identidade visual

- **Marca:** Duplla — wordmark em brush lettering (Permanent Marker, Google
  Fonts) preto sobre bloco magenta vibrante, como na logo fornecida.
  Arquivo fonte: `Logo duplla/logo final.png` (raiz do repo) — será
  copiado para `painel/public/logo.png` durante a implementação.
- **Cor de marca:** `#FF1694` (magenta vibrante, aproximado a partir da
  logo) — token CSS `--brand-magenta`, com variações mais claras/escuras
  derivadas para hover/active/disabled.
- **Paleta base:** neutra — branco/cinza-100 no modo claro, cinza-950/preto
  no modo escuro. O magenta é reservado para destaque (botões primários,
  badges de status ativo, barras de gráfico, indicadores de progresso) —
  nunca como cor de fundo extensa, para manter legibilidade em telas com
  dados densos (Conversas, Agenda, etc., em sub-projetos futuros).
- **Tipografia funcional:** Geist (via `next/font/google`), usada em todo
  texto de interface, tabelas e dados.
- **Tipografia de destaque:** Permanent Marker (Google Fonts), usada
  **apenas** no wordmark "duplla" (sidebar e tela de login) — nunca em
  tabelas, textos longos ou dados.
- **Tema:** suporte a claro e escuro via `next-themes`, com toggle na
  topbar do painel; segue a preferência do sistema operacional na primeira
  visita.

## Stack

- Next.js 15 (App Router) + TypeScript, pnpm.
- Tailwind CSS v4.
- shadcn/ui para componentes de base (Card, Input, Label, Button, Dropdown
  etc.).
- Magic UI para elementos de destaque visual na tela de login (ex.:
  `AnimatedGridPattern`, `Meteors` ou `BorderBeam` de fundo), adicionados
  via CLI compatível com shadcn:
  `npx shadcn@latest add "https://magicui.design/r/<componente>.json"`.
  Onde o Aceternity UI não tiver CLI equivalente, o componente é copiado
  manualmente para `painel/src/components/ui/effects/`.
- Tremor (`BarList`) ou Recharts para o gráfico de funil do dashboard —
  decisão final durante a implementação, conforme o resultado visual.
- `painel/` é um app Next.js **independente**, com seu próprio
  `package.json`, sem depender do `/server` nem formar workspace com ele
  nesta etapa.

## Estrutura de pastas

```
painel/
  package.json, tsconfig.json, next.config.ts, tailwind config
  src/
    app/
      layout.tsx              # fontes (Geist, Permanent Marker), ThemeProvider
      page.tsx                # redireciona para /login
      login/
        page.tsx
      (painel)/
        layout.tsx             # sidebar + topbar compartilhados
        dashboard/
          page.tsx
        conversas/
          page.tsx             # placeholder "em breve" (funcionalidade real: Sub-projeto 2)
        templates/
          page.tsx             # placeholder "em breve"
        agenda/
          page.tsx             # placeholder "em breve"
        base-conhecimento/
          page.tsx             # placeholder "em breve"
        configuracoes/
          page.tsx             # placeholder "em breve"
    components/
      layout/
        sidebar.tsx
        topbar.tsx
        theme-toggle.tsx
      dashboard/
        summary-card.tsx
        sales-funnel.tsx
      login/
        login-form.tsx
        login-hero.tsx
      ui/                      # shadcn components
        effects/                # componentes Magic UI/Aceternity copiados manualmente
    lib/
      mock-data/
        dashboard.ts            # formas de dados já alinhadas ao schema do backend
      utils.ts                  # cn() etc. (padrão shadcn)
```

## Layout e navegação

Shell compartilhado em `app/(painel)/layout.tsx`:

- **Sidebar** fixa à esquerda: wordmark "duplla" no topo (Permanent Marker
  sobre bloco magenta), depois os 7 itens de navegação. **Dashboard é a
  única tela com conteúdo real nesta etapa**; os demais 6 itens (Conversas
  incluído) levam a uma tela "em breve" simples (mesma sidebar, mesmo
  layout, conteúdo central com mensagem de "funcionalidade em construção")
  até seus respectivos sub-projetos futuros.
  Colapsa para ícones em telas médias; vira menu hambúrguer em mobile.
- **Topbar**: toggle de tema (claro/escuro) e um placeholder de
  avatar/nome da clínica (mockado, sem lógica de sessão real).

## Tela de Login (`app/login/page.tsx`)

Full-screen, sem sidebar. Hero visual com gradiente/glow magenta animado
sutil (Magic UI) como fundo, e um card central com leve efeito de vidro
fosco (glassmorphism) contendo: wordmark "duplla" grande em Permanent
Marker, campos de e-mail e senha (shadcn `Input` + `Label`), botão
primário magenta com glow sutil no hover, e um texto de apoio ("Painel da
sua clínica"). Ao submeter o formulário — **sem validação real** — navega
direto para `/dashboard`. É a única tela do painel com efeitos visuais
ousados; o restante do produto prioriza clareza sobre dados reais.

## Dashboard (`app/(painel)/dashboard/page.tsx`)

- **Cards de resumo** (grid de 4, topo da página): Conversas ativas,
  Agendamentos do dia, Novos leads, Taxa de conversão. Cada card (shadcn
  `Card`) mostra um número grande, um label, e um indicador de tendência
  (seta + % vs. período anterior, mockado), com destaque magenta sutil no
  ícone.
- **Funil de vendas**: visualização de barras horizontais decrescentes
  (novo → qualificado → agendado → atendido), cada estágio numerado e
  colorido em gradiente do neutro ao magenta conforme avança no funil.
- Todos os dados vêm de `painel/src/lib/mock-data/dashboard.ts`, com
  formas de dados pensadas para bater com o schema real do backend
  (`leads`, `agendamentos`, `conversas` — ver
  `db/migrations/0001_init.sql`) quando a integração futura acontecer.

## Fora de escopo (adiado para sub-projetos futuros)

- Telas de Conversas (funcionalidade real), Templates, Agenda,
  Base de Conhecimento, Configurações — hoje só existem como placeholders
  "em breve" na navegação.
- Qualquer integração real com o `/server` (autenticação, dados reais,
  WhatsApp, Google Calendar).
- Testes automatizados (E2E ou unitários) — mesma decisão aplicada ao
  scaffold do backend: scaffold visual primeiro, testes quando houver
  lógica de negócio real para testar.

## Verificação

Puramente visual/mockado nesta etapa: rodar `pnpm dev` e conferir
manualmente as telas de Login e Dashboard nos temas claro e escuro, em
largura desktop e mobile (sidebar colapsada/hambúrguer). Sem testes
automatizados nesta etapa.
