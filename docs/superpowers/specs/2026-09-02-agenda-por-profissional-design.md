# Agenda por Profissional

## Contexto

Segundo sub-projeto da iniciativa de múltiplos profissionais/
especialidades, depois do Cadastro de Profissionais e Especialidades
(já implementado — tabelas `profissionais`/`profissional_disponibilidade`
com RLS ativo, testado ao vivo contra Postgres real). A motivação
original: hoje é possível marcar dois agendamentos conflitantes com
profissionais diferentes no mesmo horário sem nenhum aviso, porque a
Agenda trata a clínica como um recurso único. Este ciclo resolve isso.

## Escopo

- `agendamentos` ganha um vínculo com um profissional (`profissional_id`,
  nullable no banco — agendamentos antigos ficam sem profissional —
  mas obrigatório na API para criação de agendamentos novos).
- Duração fixa de 30 minutos por agendamento, usada apenas para
  calcular sobreposição de horário (não é um campo editável — é uma
  constante do backend).
- Checagem de conflito: um agendamento novo/editado não pode sobrepor
  outro agendamento não-cancelado do MESMO profissional.
- Checagem de disponibilidade: um agendamento novo/editado precisa
  caber inteiro dentro de algum bloco de disponibilidade cadastrado
  para aquele profissional naquele dia da semana (usa
  `profissional_disponibilidade`, já existente).
- Ambas as checagens retornam 409 com mensagem específica, tanto na
  criação quanto na edição (quando `dataHora`/`profissionalId` mudam).
- Visão do dia na Agenda reorganizada: agrupada por profissional/
  especialidade em vez de lista única. Agendamentos sem profissional
  (legado) aparecem numa seção "Sem profissional".

Fora de escopo: duração variável por agendamento (fica como melhoria
futura, quando o sub-projeto 3 ativar "duração padrão da consulta" em
Configurações); qualquer mudança na visão mensal do calendário (só a
visão do dia, ao clicar, é reorganizada); notificação/aviso proativo
de conflito antes do envio do formulário (a checagem acontece no
backend, ao salvar).

## Modelo de dados

Uma coluna nova, sem tabela nova:

```sql
ALTER TABLE agendamentos ADD COLUMN profissional_id UUID
    REFERENCES profissionais(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_agendamentos_profissional_id ON agendamentos(profissional_id);
```

`ON DELETE SET NULL` (não `CASCADE`) porque profissionais nunca são
excluídos de verdade pela aplicação (só desativados via `ativo =
false`), mas a coluna é modelada para não perder o histórico do
agendamento caso isso mude no futuro.

## Regras de negócio

- **Janela ocupada**: `[dataHora, dataHora + 30 minutos)`.
- **Conflito**: existe outro agendamento do MESMO `profissional_id`,
  com `status != 'cancelado'`, cuja janela ocupada sobrepõe a nova —
  ou seja, `existente.dataHora < novaJanela.fim AND
  existente.dataHora + 30min > novaJanela.inicio`.
- **Disponibilidade**: existe pelo menos um bloco em
  `profissional_disponibilidade` para aquele `profissional_id` e
  `dia_semana` (derivado de `dataHora`) tal que
  `bloco.hora_inicio <= horaDoAgendamento` E `bloco.hora_fim >=
  horaDoAgendamento + 30min` (o agendamento cabe inteiro dentro do
  bloco).
- As duas checagens rodam tanto no `POST` (sempre) quanto no `PATCH`
  (só quando `dataHora` ou `profissionalId` estão sendo alterados —
  editar só `observacoes`/`status`, por exemplo, não re-valida).
- Na edição, a checagem de conflito exclui o próprio agendamento (ele
  não pode "colidir consigo mesmo").

## Arquitetura

**Backend:**
- `server/src/db/schema.ts` — `agendamentos` ganha `profissionalId:
  uuid("profissional_id").references(() => profissionais.id, {
  onDelete: "set null" })`.
- `db/migrations/0005_agendamentos_profissional.sql` — a coluna +
  índice acima.
- `server/src/routes/agendamentos.ts`:
  - `POST /`: exige `profissionalId` no body; valida que pertence à
    clínica e está `ativo`; roda checagem de conflito e de
    disponibilidade antes do `INSERT`; retorna 409 com
    `{ error: "..." }` específico para cada caso de falha.
  - `PATCH /:id`: se `dataHora` ou `profissionalId` vierem no body,
    roda as mesmas duas checagens (excluindo o próprio id) antes do
    `UPDATE`.
  - `GET /`: `LEFT JOIN profissionais` (não `INNER JOIN`, para não
    esconder agendamentos antigos sem profissional); retorna
    `profissionalId`/`profissionalNome`/`especialidade` (todos
    nullable).

**Painel:**
- `painel/src/lib/api/agendamentos.ts` — tipo `Agendamento` ganha
  `profissionalId: string | null`, `profissionalNome: string | null`,
  `especialidade: string | null`; `CriarAgendamentoPayload` ganha
  `profissionalId: string` (obrigatório); tratamento de 409 nas
  funções de criar/atualizar (propaga a mensagem específica do
  backend em vez da genérica).
- `painel/src/components/agenda/agendamento-form-dialog.tsx` — novo
  `Select` de profissional (só os `ativo: true`), obrigatório para
  criar; mostra a mensagem de erro específica do 409 via toast.
- `painel/src/components/agenda/dia-detalhe-dialog.tsx` — lista do
  dia agrupada por profissional/especialidade; seção "Sem
  profissional" para agendamentos legados, ao final.
- `painel/src/components/agenda/calendario-mensal.tsx` — busca a
  lista de profissionais ativos uma vez (via `fetchProfissionais`,
  já existente) e repassa para o formulário.

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos. Verificação manual real contra o Postgres (já rodando
nesta máquina): cadastrar um profissional de teste com disponibilidade
limitada (ex.: só terças 9h-12h), tentar marcar um agendamento fora
desse horário e confirmar o 409 de disponibilidade; marcar dois
agendamentos com menos de 30 minutos de diferença para o mesmo
profissional e confirmar o 409 de conflito; confirmar que a visão do
dia agrupa corretamente por profissional.
