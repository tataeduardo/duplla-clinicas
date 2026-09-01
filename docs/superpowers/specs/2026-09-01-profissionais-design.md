# Cadastro de Profissionais e Especialidades

## Contexto

Primeiro sub-projeto de uma iniciativa maior: hoje a Agenda trata todos
os agendamentos da clínica como um recurso único (uma clínica = uma
agenda), o que não reflete a realidade de clínicas com múltiplos
profissionais de especialidades diferentes, cada um com sua própria
disponibilidade (ex.: um ortodontista que só atende às terças, um
cirurgião que atende quartas de manhã) — hoje é possível marcar dois
agendamentos conflitantes com profissionais diferentes no mesmo
horário sem nenhum aviso.

A solução completa envolve três sub-projetos:

1. **Cadastro de Profissionais e Especialidades** (este documento) —
   pré-requisito dos outros dois.
2. **Agenda por Profissional** (futuro) — agendamentos passam a
   referenciar um profissional, o formulário exige escolher quem
   atende, e passa a existir checagem de conflito de horário por
   profissional. Inclui também reorganizar a visualização da Agenda:
   ao clicar num dia, abrir uma visão organizada por
   especialidade/profissional em vez de uma lista única de todos os
   agendamentos do dia.
3. **Prompt do agente / comportamento / horário geral da clínica**
   (futuro, independente dos outros dois) — ativa os campos
   `clinicas.prompt_customizado`/`horario_funcionamento`, que já
   existem no banco desde o scaffold original mas nunca foram usados.

## Escopo

- Cadastro de profissionais: nome, especialidade (texto livre — varia
  demais entre clínicas odontológicas/estéticas para justificar uma
  lista fixa), e disponibilidade semanal (múltiplos blocos de
  horário por dia da semana, ex.: terça de manhã E terça à noite).
- CRUD completo: criar, listar, editar, e "excluir" (que marca
  `ativo = false`, sem remover o cadastro — necessário porque o
  sub-projeto 2 vai vincular agendamentos a profissionais, e um
  profissional com histórico não pode simplesmente desaparecer).
- Sem login próprio por profissional — é só um cadastro que a
  dona/equipe gerencia usando o login único já existente da clínica.
- Interface: nova seção dentro da tela Configurações já existente
  (hoje 100% mockada) — só essa seção passa a ter dados reais neste
  ciclo; o resto de Configurações (nome da clínica, prompt, horário
  geral, regras de agendamento) continua mockado, fica para o
  sub-projeto 3.

Fora de escopo: vincular agendamentos a profissionais e checar
conflito de horário (sub-projeto 2); reorganizar a visualização da
Agenda por especialidade (também sub-projeto 2, sugestão já registrada
para quando chegarmos lá); contas de login separadas por profissional
(decisão explícita — mantém consistência com a decisão já tomada no
ciclo da Agenda de login único por clínica); os demais campos da tela
Configurações.

## Modelo de dados

Duas tabelas novas, seguindo exatamente o padrão já estabelecido
(RLS ativo, `clinica_id` em toda tabela, filtro explícito + policy):

```sql
CREATE TABLE profissionais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    especialidade TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE profissional_disponibilidade (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL
);
```

`dia_semana`: 0 = domingo ... 6 = sábado (mesma convenção já usada no
resto do projeto, ex. `Date.getDay()` no frontend). Um profissional
pode ter múltiplas linhas com o mesmo `dia_semana` (blocos separados
no mesmo dia). `clinica_id` em `profissional_disponibilidade` é
redundante com o que já se obtém via `profissional_id` → `profissionais.clinica_id`,
mas é mantido por consistência com o padrão do projeto (toda tabela
protegida por RLS tem `clinica_id` direto, permitindo a mesma policy
`tenant_isolation` sem indireção).

Ambas as tabelas recebem `ENABLE`/`FORCE ROW LEVEL SECURITY` e a
policy `tenant_isolation` (mesmo padrão de `db/migrations/0001_init.sql`),
e a role `duplla_app` recebe `GRANT SELECT, INSERT, UPDATE, DELETE`
em ambas (nova migration `db/migrations/0004_profissionais.sql`).

## Arquitetura

**Backend:**
- `server/src/routes/profissionais.ts` (novo router, montado em
  `/painel/profissionais`, `requireAuth` + `withClinicaContext`):
  - `GET /` → lista todos os profissionais da clínica (ativos e
    inativos), cada um com seus blocos de disponibilidade aninhados:
    `{ id, nome, especialidade, ativo, disponibilidade: [{ diaSemana, horaInicio, horaFim }] }[]`.
  - `POST /` → cria o profissional e insere os blocos de
    disponibilidade informados, na mesma transação.
  - `PATCH /:id` → atualiza `nome`/`especialidade`/`ativo`; se vier
    `disponibilidade` no body, apaga todos os blocos existentes desse
    profissional e insere os novos (substituição completa, mais
    simples que diff incremental) — tudo na mesma transação.
  - Sem rota `DELETE` — "excluir" na UI chama `PATCH` com
    `{ ativo: false }`.

**Painel:**
- `painel/src/lib/api/profissionais.ts` (novo) — tipos `Profissional`,
  `DisponibilidadeBloco`, `SalvarProfissionalPayload`;
  `fetchProfissionais()`, `criarProfissional(payload)`,
  `atualizarProfissional(id, payload)`. Mesmo padrão de
  `SessaoExpiradaError`/tratamento de 401 dos módulos anteriores.
- `painel/src/components/configuracoes/profissionais-card.tsx` (novo)
  — componente autossuficiente (busca e gerencia seus próprios dados
  via `useEffect`/estado local), inserido como mais um `<Card>` dentro
  de `ConfiguracoesView`, sem alterar o resto da tela. Lista cada
  profissional com nome, especialidade, resumo compacto dos horários
  (ex.: "Ter 9h–12h, Ter 19h–21h") e um badge ativo/inativo.
- Formulário de criar/editar (novo dialog): campos nome e
  especialidade, mais uma lista repetível de blocos de horário (dia
  da semana + início + fim, com botão de adicionar/remover linha).
- "Desativar"/"reativar" usa um toggle direto (sem diálogo de
  confirmação) — é uma ação reversível, diferente de uma exclusão de
  verdade.

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos. Verificação manual: criar um profissional com múltiplos
blocos de horário (incluindo dois blocos no mesmo dia), editar,
desativar, reativar, e confirmar que tudo persiste corretamente no
banco entre recarregamentos de página.
