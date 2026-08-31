# Dashboard com Dados Reais

## Contexto

Segundo sub-projeto da integração entre o Painel do Dono e o backend,
depois da Fundação de Autenticação (login real, sessão via JWT). O
Dashboard hoje mostra dados 100% mockados; este ciclo troca isso por
consultas reais ao Postgres, exceto a mini-lista de conversas em
destaque, que fica mockada até o ciclo de integração da tela de
Conversas (o schema atual não tem o conceito de "status da conversa"
usado ali).

## Escopo

- Endpoint `GET /painel/dashboard` (autenticado) agregando as 4
  métricas com tendência, o funil de vendas e o gráfico semanal de
  agendamentos.
- Extensão do seed com leads/conversas/agendamentos de exemplo para a
  clínica de desenvolvimento, para o Dashboard mostrar números reais
  (não zerados) desde já.
- Painel busca dados reais via `DashboardView` (client component,
  mesmo padrão de Conversas/Agenda).

Fora de escopo: mini-lista de conversas em destaque (continua
mockada); qualquer schema novo para "status de conversa" (fica para o
ciclo de Conversas); paginação/filtros no Dashboard.

## Definição das métricas

Todas as consultas são filtradas por `clinica_id` da clínica logada
(via `req.clinicaId`, populado pelo `requireAuth`).

- **Conversas ativas**: `COUNT(DISTINCT lead_id)` em `conversas` com
  `created_at >= now() - interval '24 hours'`. Tendência: essa janela
  vs. as 24h imediatamente anteriores.
- **Agendamentos do dia**: `COUNT(*)` em `agendamentos` com
  `data_hora::date = CURRENT_DATE`. Tendência: hoje vs. ontem
  (calendário, não janela rolante).
- **Novos leads**: `COUNT(*)` em `leads` com
  `created_at >= now() - interval '24 hours'`. Tendência: essa janela
  vs. as 24h imediatamente anteriores.
- **Taxa de conversão**: `leads` com `status = 'convertido'` criados
  nos últimos 7 dias ÷ total de `leads` criados nos últimos 7 dias
  (× 100, arredondado). Se o total for zero, a taxa é 0. Tendência:
  essa semana vs. a semana anterior (mesma janela de 7 dias).
- **Funil de vendas** (sem janela de tempo — contagem acumulada de
  toda a base de leads da clínica):
  - Novo: total de `leads`.
  - Qualificado: `leads` com `status IN ('qualificado', 'convertido')`.
  - Agendado: `leads` distintos com pelo menos uma linha em
    `agendamentos`.
  - Atendido: `leads` distintos com pelo menos uma linha em
    `agendamentos` com `status = 'concluido'`.
- **Gráfico semanal**: `agendamentos` agrupados por dia
  (`date_trunc('day', data_hora)`), de segunda a domingo da semana
  atual (fuso do servidor). Dias sem agendamento aparecem com `0`.

Cálculo de tendência (contagens): se o valor do período anterior for
`0`, a tendência é "up"/100 se o valor atual for `> 0`, senão "down"/0.
Caso contrário, `delta = round(((atual - anterior) / anterior) * 100)`,
direção "up" se `delta >= 0`. Reaproveitado também para a taxa de
conversão (comparando as duas taxas calculadas).

## Arquitetura

**Backend:**
- `server/src/services/dashboard.ts` — função
  `getDashboardData(clinicaId: string): Promise<DashboardData>` com
  toda a lógica de consulta (Drizzle) e cálculo de tendência.
- `server/src/routes/painel.ts` — nova rota
  `GET /dashboard` (dentro do `painelRouter`, então
  `/painel/dashboard`), protegida por `requireAuth`, chamando o
  serviço acima.
- `server/src/db/seed.ts` — estendido para inserir (se a clínica de
  desenvolvimento ainda não tiver nenhum lead) uma leva de leads com
  status variados, mensagens em `conversas` para alguns deles, e
  agendamentos distribuídos pela semana atual — todos com timestamps
  calculados a partir de `Date.now()` no momento em que o seed roda
  (mesmo cuidado já usado nos mocks do frontend, para os números não
  ficarem "velhos" com o tempo).

**Painel:**
- `painel/src/lib/api/dashboard.ts` (novo) — tipos
  `SummaryMetric`/`FunnelStage`/`AgendamentosDia`/`DashboardData` e a
  função `fetchDashboardData()` (faz `GET /api/painel/dashboard`,
  redireciona para `/login` em `401`, lança erro nos demais casos de
  falha). Substitui `painel/src/lib/mock-data/dashboard.ts` (que é
  removido — não sobra mock estático, só os tipos e o fetch).
- `painel/src/components/dashboard/dashboard-view.tsx` (novo) —
  orquestrador client-side: busca os dados no mount, mostra estado de
  carregamento, renderiza a linha compacta de métricas, os dois cards
  grandes e o funil com os dados reais.
- `painel/src/components/dashboard/agendamentos-semana-card.tsx` —
  passa a receber `dadosSemana: AgendamentosDia[]` como prop em vez de
  importar o mock estático.
- `painel/src/app/(painel)/dashboard/page.tsx` — vira um wrapper fino
  renderizando `<DashboardView />`.
- `painel/src/components/dashboard/conversas-destaque-card.tsx` — sem
  mudanças (continua com a mini-lista mockada).

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos. Verificação manual (depende de Docker, adiada para o
usuário): subir Postgres, rodar migrations, rodar `pnpm seed`, fazer
login e conferir que o Dashboard mostra números reais (não mockados,
não zerados) batendo com os dados inseridos pelo seed.
