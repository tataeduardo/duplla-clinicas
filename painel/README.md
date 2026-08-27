# Painel do Dono

Frontend do Painel do Dono do "duplla-clinicas" — dashboard multi-tenant
onde a dona da clínica gerencia o atendimento via WhatsApp feito pelo
agente de IA.

## Status

Fundação + Login + Dashboard implementados com **dados mockados** (sem
conexão ao `/server` ainda). As demais telas (Conversas, Templates,
Agenda, Base de Conhecimento, Configurações) existem na navegação como
"em breve" — a funcionalidade real de cada uma vem em ciclos futuros.

A sidebar hoje é binária (completa a partir do breakpoint `md`,
substituída por menu hambúrguer abaixo dele) — o estado intermediário
"colapsada para ícones" em telas médias, previsto na spec original,
ainda não foi implementado e fica para um ciclo futuro.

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

Next.js 16 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui,
next-themes, Magic UI, Recharts, pnpm.

Os componentes shadcn/ui deste projeto são baseados em `@base-ui/react`,
não em Radix UI — qualquer prop `asChild` de exemplos/documentação do
shadcn "clássico" deve virar `render` aqui.
