# Agenda com Dados Reais

## Contexto

Terceiro sub-projeto da integração entre o Painel do Dono e o backend,
depois da Fundação de Autenticação e do Dashboard com Dados Reais. A
tela de Agenda hoje é 100% mockada (calendário mensal só de leitura,
com um array estático). Este ciclo troca isso por dados reais do
Postgres, e amplia o escopo original: além de visualizar, a dona da
clínica ou um funcionário (usando o mesmo login único da clínica —
sem contas separadas) passa a poder criar, editar e "excluir"
(cancelar) agendamentos manualmente pela tela.

## Escopo

- Visualização do calendário mensal com agendamentos reais, buscados
  por mês (`GET /painel/agendamentos?mes=YYYY-MM`).
- Criação de agendamento: escolher um lead já cadastrado OU cadastrar
  um lead novo (nome + telefone) na hora, mais data/hora e observações.
- Edição de agendamento existente: data/hora, observações e status
  (confirmado/cancelado/concluido).
- "Exclusão" de agendamento: não remove a linha do banco — marca
  `status = "cancelado"`, preservando histórico. Usa o mesmo endpoint
  de edição (`PATCH`), sem rota `DELETE` separada.
- Novo endpoint `GET /painel/leads` para listar leads da clínica (usado
  na busca/seleção de lead ao criar um agendamento) — não existia
  nenhum endpoint de leads até agora.
- Correção do subtítulo da tela, que hoje menciona "sincronizado com o
  Google Calendar" sem essa integração existir de fato.

Fora de escopo: contas de acesso separadas por funcionário (login
continua único por clínica); integração real com Google Calendar;
exclusão física (`DELETE`) de agendamentos; paginação além de
mês-a-mês; edição do lead vinculado a um agendamento já criado (para
trocar o lead, cancela-se e cria-se outro).

## Modelo de dados e regras

Sem mudança de schema. Reaproveita `leads` e `agendamentos`
(`server/src/db/schema.ts`), já existentes.

- `agendamentos.status` tem `CHECK` no banco:
  `IN ('confirmado', 'cancelado', 'concluido')`. Criação sempre usa
  `"confirmado"`. Edição pode mudar para qualquer um dos três.
- `agendamentos.observacoes` é o campo de texto livre real (o mock
  usava `servico`, que não existe no schema).
- Criar agendamento com lead novo: insere primeiro em `leads`
  (`telefone`, `nome`, `origem: "manual"`), depois usa o `id` retornado
  para o `agendamentos.leadId`. Uma única operação lógica (do ponto de
  vista da API), duas inserções no banco.
- Todas as consultas/mutações são filtradas por `clinica_id` da clínica
  logada (`req.clinicaId`, via `requireAuth`) — sem exceção.
- `GET /painel/agendamentos?mes=YYYY-MM`: filtra por
  `data_hora` dentro do mês informado (do primeiro ao último dia,
  inclusive), ordenado por `data_hora` ascendente. `mes` ausente ou mal
  formatado retorna 400.

## Arquitetura

**Backend:**
- `server/src/routes/agendamentos.ts` (novo router, montado em
  `/painel/agendamentos`, todas as rotas com `requireAuth`):
  - `GET /?mes=YYYY-MM` — lista agendamentos do mês, com `leadNome` via
    join em `leads`. Retorna
    `{ id, leadId, leadNome, observacoes, dataHora, status }[]`.
  - `POST /` — cria agendamento. Body:
    `{ leadId, dataHora, observacoes }` OU
    `{ leadNovo: { nome, telefone }, dataHora, observacoes }`
    (mutuamente exclusivos — validado no handler). Status inicial
    sempre `"confirmado"`.
  - `PATCH /:id` — atualização parcial de `dataHora`/`observacoes`/
    `status`. A ação de "excluir" da UI chama este mesmo endpoint com
    `{ status: "cancelado" }`.
- `server/src/routes/leads.ts` (novo router, montado em
  `/painel/leads`, `requireAuth`):
  - `GET /` — lista `{ id, nome, telefone }[]` de todos os leads da
    clínica logada.

**Painel:**
- `painel/src/lib/api/agendamentos.ts` (novo) — tipo `Agendamento`
  (`id`, `leadId`, `leadNome`, `observacoes`, `dataHora`, `status`);
  `fetchAgendamentos(mes: string)`, `criarAgendamento(payload)`,
  `atualizarAgendamento(id, payload)`; mesmo padrão de
  `SessaoExpiradaError`/tratamento de 401 já usado em
  `lib/api/dashboard.ts`.
- `painel/src/lib/api/leads.ts` (novo) — tipo `Lead` (`id`, `nome`,
  `telefone`); `fetchLeads()`.
- Remove `painel/src/lib/mock-data/agendamentos.ts` (mock estático
  apagado, sem sobra).
- `painel/src/components/agenda/calendario-mensal.tsx` — passa a
  buscar via `fetchAgendamentos(mes)` a cada navegação de mês (troca a
  fonte dos dados; mantém o loading state que já existe).
- `painel/src/components/agenda/dia-celula.tsx` — agendamentos com
  `status === "cancelado"` recebem estilo riscado/opacidade reduzida.
- `painel/src/components/agenda/dia-detalhe-dialog.tsx` — troca o
  rótulo de "serviço" por `observacoes`, mostra um badge de status,
  adiciona botões "Editar" e "Excluir" por item, e um botão "Novo
  agendamento" (abre o formulário com o dia já preenchido).
- `painel/src/components/agenda/agendamento-form-dialog.tsx` (novo,
  cria e edita) — campos data/hora e observações; `Select` de lead
  existente (populado via `fetchLeads()`, mesmo padrão de `items` já
  usado em `send-template-dialog.tsx`) com alternância para "cadastrar
  novo lead" (campos nome + telefone); no modo edição, mostra também um
  `Select` de status.
- `painel/src/components/agenda/excluir-agendamento-alert-dialog.tsx`
  (novo, mesma estrutura de
  `base-conhecimento/excluir-item-alert-dialog.tsx`) — confirma e
  chama `atualizarAgendamento(id, { status: "cancelado" })`.
- `painel/src/app/(painel)/agenda/page.tsx` — troca o subtítulo
  "Agendamentos sincronizados com o Google Calendar" por um texto que
  reflete a realidade (ex.: "Visualize e gerencie os agendamentos da
  sua clínica").

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos. Verificação manual (depende de Docker, adiada para o
usuário): subir Postgres, rodar migrations, logar, navegar entre
meses, criar agendamento com lead existente, criar agendamento com
lead novo, editar data/hora e observações, marcar como concluído,
excluir (confirmar que o status vira "cancelado" no banco, sem a linha
desaparecer), e confirmar que tudo persiste corretamente entre
recarregamentos de página.
