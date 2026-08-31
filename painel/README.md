# Painel do Dono

Frontend do Painel do Dono do "duplla-clinicas" — dashboard multi-tenant
onde a dona da clínica gerencia o atendimento via WhatsApp feito pelo
agente de IA.

## Status

Todas as 7 telas do produto (Login, Dashboard, Conversas, Templates,
Agenda, Base de Conhecimento, Configurações) estão implementadas com
**dados mockados**; a autenticação já é integrada de verdade com o
`/server` (ver seção Autenticação abaixo) — WhatsApp e Google Calendar
ainda não têm integração real.

A sidebar hoje é binária (completa a partir do breakpoint `md`,
substituída por menu hambúrguer abaixo dele) — o estado intermediário
"colapsada para ícones" em telas médias, previsto na spec original,
ainda não foi implementado e fica para um ciclo futuro.

## Autenticação

O painel agora exige login real contra o backend (`/api/auth/login`,
proxiado via `next.config.ts`). Use as credenciais da clínica de
desenvolvimento (criadas via `pnpm seed` no backend):

- E-mail: `dona@clinicasorriso.com.br`
- Senha: `duplla123`

Rotas do painel redirecionam para `/login` sem sessão válida
(`painel/src/middleware.ts`).

## Rodando localmente

```bash
cd painel
pnpm install
pnpm dev
```

Abra http://localhost:3000 — redireciona para `/login`. O login exige
e-mail/senha válidos da clínica seedada (ver seção Autenticação).

O backend precisa estar rodando em `:3333` (`cd server && pnpm dev`,
depois de `pnpm migrate` e `pnpm seed`) para o login funcionar — sem
ele, o painel sobe normalmente mas o login falha por não conseguir
alcançar o backend.

## Checklist de verificação manual

Depois de rodar `pnpm dev`, confira no navegador:

- [ ] `/login`: hero com efeito de fundo (Meteors) visível, card central
      legível, wordmark "duplla" em Permanent Marker, botão "Entrar" com
      leve glow no hover.
- [ ] Submeter o formulário de login com credenciais válidas da clínica
      seedada navega para `/dashboard`; credenciais inválidas mostram
      erro e não navegam.
- [ ] `/dashboard`: 4 cards de resumo, funil de vendas com barras
      decrescentes coloridas do cinza ao magenta.
- [ ] Clicar no ícone de sol/lua na topbar alterna entre tema claro e
      escuro em toda a tela (sidebar, cards, funil).
- [ ] Reduzir a largura da janela para mobile: a sidebar desaparece e um
      ícone de menu (☰) na topbar abre a navegação num painel lateral.
- [ ] `/conversas`: lista de conversas com busca funcionando; selecionar uma
      conversa mostra o histórico à direita; "Pausar agente" muda o status
      e habilita a caixa de resposta manual; enviar uma mensagem manual
      aparece no histórico; "Retomar agente" desabilita a caixa de novo;
      o badge de janela de 24h muda de cor conforme a conversa mockada
      (verde/âmbar/vermelho); em largura mobile, selecionar uma conversa
      esconde a lista e mostra um botão de voltar.
- [ ] `/templates`: lista de templates aparece; clicar em "Enviar template"
      abre um modal com seletor de lead; confirmar o envio mostra um toast
      de sucesso e fecha o modal.
- [ ] `/agenda`: grade mensal aparece com o dia de hoje destacado em
      magenta; navegar para o mês seguinte e anterior funciona; clicar
      num dia com agendamentos (ou em "+N mais") abre um modal com a
      lista completa daquele dia; o botão "Hoje" volta para o mês atual.
- [ ] `/base-conhecimento`: criar um novo item preenchendo título, conteúdo
      e tags mostra o card na lista com as tags como badges; editar um
      item existente abre o formulário pré-preenchido; excluir pede
      confirmação antes de remover.
- [ ] `/configuracoes`: alterar o nome da clínica, tipo, tom de voz,
      regras de agendamento e desligar/ligar um dia da semana funciona;
      clicar em "Salvar alterações" mostra um toast de confirmação.
- [ ] Com o backend rodando (`docker compose up`, `pnpm migrate`,
      `pnpm seed`, `pnpm dev` no `server/`) e o painel rodando
      (`pnpm dev`), fazer login com a clínica de desenvolvimento e
      confirmar que chega ao `/dashboard`; conferir que o nome da
      clínica aparece na topbar; clicar em sair e confirmar que volta
      para `/login`; tentar acessar `/dashboard` diretamente sem estar
      logado e confirmar o redirect para `/login`.

## Stack

Next.js 16 (App Router) + TypeScript, Tailwind CSS v4, shadcn/ui,
next-themes, Magic UI, Recharts, sonner (toasts), pnpm.

Os componentes shadcn/ui deste projeto são baseados em `@base-ui/react`,
não em Radix UI — qualquer prop `asChild` de exemplos/documentação do
shadcn "clássico" deve virar `render` aqui.
