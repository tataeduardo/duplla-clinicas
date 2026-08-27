# Painel do Dono — Telas de Templates e Agenda

## Contexto

Terceiro sub-projeto do frontend do Painel do Dono, depois da Fundação
(Login + Dashboard) e da tela de Conversas. Implementa duas telas hoje
placeholder "em breve": Templates e Agenda. Dados mockados nesta etapa,
sem conexão ao `/server` nem ao Google Calendar/Meta.

## Escopo

**Templates:**
- Lista de templates aprovados pela Meta.
- Botão "Enviar template" por linha, abrindo um seletor de lead (mockado)
  com conversa fechada há mais de 24h, e confirmação via toast.

**Agenda:**
- Grade mensal de calendário (construída com Tailwind, sem biblioteca de
  calendário), com navegação entre meses e botão "Hoje".
- Agendamentos mockados exibidos como chips nas células do dia; detalhe
  completo do dia num modal ao clicar na célula ou em "+N mais".

Fora de escopo: envio real de templates via API da Meta, sincronização
real com Google Calendar, CRUD de agendamentos (criar/editar/cancelar).

## Arquitetura

`src/app/(painel)/templates/page.tsx` e `src/app/(painel)/agenda/page.tsx`
substituem os placeholders "em breve" da Fundação. Novos componentes
shadcn: `Dialog` (reaproveitado para o seletor de lead do envio de
template e para o detalhe de agendamentos do dia) e `Select` (dropdown de
lead). Nova dependência: `sonner`, para o toast de confirmação — padrão
atual do shadcn/ui para notificações (o componente `Toast` antigo foi
descontinuado). Dados mockados em `src/lib/mock-data/templates.ts` e
`src/lib/mock-data/agendamentos.ts`.

## Tela de Templates

Lista de templates (um `Card` ou linha por template) mostrando: nome,
categoria (ex. "Reengajamento", "Confirmação de agendamento"), trecho do
texto aprovado pela Meta, e um botão "Enviar template".

Ao clicar em "Enviar template": abre um `Dialog` com um `Select` listando
leads mockados com conversa fechada há mais de 24h (mesma ideia de
"janela expirada" já modelada na tela de Conversas). Ao confirmar: fecha
o modal e mostra um toast de sucesso ("Template enviado para {nome do
lead}"), sem nenhum envio real.

## Tela de Agenda

Grade mensal construída do zero com Tailwind:
- Dias da semana no topo, células por dia do mês corrente; dias de
  meses adjacentes (início/fim da grade) aparecem esmaecidos.
- Navegação `‹`/`›` entre meses, e um botão "Hoje" para voltar ao mês
  atual.
- Cada célula mostra até 2 agendamentos mockados como chips pequenos
  (horário + nome do lead, destaque magenta sutil); acima de 2, mostra
  um indicador "+N mais".
- Clicar na célula do dia ou no "+N mais" abre um `Dialog` listando todos
  os agendamentos daquele dia com detalhes (horário, lead, serviço).

Agendamentos mockados distribuídos ao redor do mês atual (alguns dias
passados, hoje, e próximos dias), para que a navegação entre meses tenha
o que mostrar em pelo menos dois meses (atual e o seguinte).

## Dados mockados

- `src/lib/mock-data/templates.ts`: lista de 4-5 templates (nome,
  categoria, texto).
- `src/lib/mock-data/agendamentos.ts`: lista de agendamentos (lead,
  data/hora, serviço), distribuídos ao redor do mês atual conforme
  descrito acima. Formas pensadas para se aproximar da tabela
  `agendamentos` do backend (ver `db/migrations/0001_init.sql`).

## Verificação

Sem testes automatizados — mesmo padrão dos sub-projetos anteriores.
Verificação via `pnpm build` (typecheck) e checagem manual: abrir
Templates, enviar um template mockado e confirmar o toast; abrir Agenda,
navegar entre meses, clicar num dia com agendamentos e conferir o
detalhe no modal.
