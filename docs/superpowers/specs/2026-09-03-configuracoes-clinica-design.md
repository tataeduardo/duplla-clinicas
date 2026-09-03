# Configurações da Clínica

## Contexto

Terceiro e último sub-projeto da iniciativa de múltiplos profissionais/
especialidades, depois do Cadastro de Profissionais e Especialidades e
da Agenda por Profissional (ambos já implementados). A tela de
Configurações do painel já existe visualmente, mas roda 100% com dados
mockados (`painel/src/lib/mock-data/configuracoes.ts`) — nenhuma
chamada ao backend, "Salvar alterações" só mostra um toast e descarta
tudo. Este ciclo conecta essa tela a dados reais e resolve uma dívida
deixada pela Agenda por Profissional: a duração fixa de 30 minutos
usada nas checagens de conflito/disponibilidade era, por design,
provisória — o spec daquele ciclo já registrava que ficaria assim "até
o sub-projeto 3 ativar 'duração padrão da consulta' em Configurações".

## Escopo

- Tela de Configurações passa a ler e gravar dados reais da clínica
  autenticada (hoje só existe em memória local, `useState` inicializado
  com um mock).
- Campos já existentes na tabela `clinicas` que passam a ser editáveis
  de verdade: `nome`, `tipo`, `promptCustomizado` (um único campo de
  texto livre, cobrindo tom de voz e comportamento juntos —
  intencionalmente não dividido em dois campos), `horarioFuncionamento`
  (jsonb já existente, mesmo formato que a tela mockada já usa).
- Campos novos na tabela `clinicas`: `duracaoPadraoMinutos` (substitui
  a constante fixa de 30 min hoje hardcoded no backend da Agenda por
  Profissional), `antecedenciaMinimaHoras` (nova regra de negócio, hoje
  inexistente em qualquer lugar do sistema), `servicosPrestados` (lista
  simples de nomes de serviço, sem preço/duração individual).
- `telefoneWhatsapp` continua somente leitura nesta tela (é o número
  conectado via integração do WhatsApp, não um dado editável aqui).
- Mudança retroativa no backend da Agenda por Profissional:
  `verificarConflito`/`verificarDisponibilidade` deixam de usar a
  constante `DURACAO_PADRAO_MINUTOS = 30` e passam a receber a duração
  como parâmetro, lido de `clinicas.duracaoPadraoMinutos`; `POST`/`PATCH`
  de agendamentos passam a rejeitar (`400`) uma `dataHora` mais próxima
  de agora do que `antecedenciaMinimaHoras` permite.

Fora de escopo: duração/preço por serviço individual (fica para um
ciclo futuro, se algum dia a clínica quiser detalhar cada serviço
separadamente); múltiplos usuários/logins por clínica (já decidido em
ciclos anteriores que não existe); qualquer mudança no agente de
WhatsApp/webhook além de continuar consumindo `promptCustomizado` como
já faz hoje; qualquer mudança na Agenda por Profissional além de trocar
a constante fixa de duração pelo valor configurável e adicionar a
checagem de antecedência mínima.

## Modelo de dados

Só colunas novas em `clinicas`, sem tabela nova:

```sql
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS duracao_padrao_minutos SMALLINT NOT NULL DEFAULT 30;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS antecedencia_minima_horas SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS servicos_prestados TEXT[];
```

- `duracao_padrao_minutos` default `30` — mantém o comportamento atual
  da Agenda por Profissional idêntico até a clínica mudar o valor.
- `antecedencia_minima_horas` default `0` — desabilita a checagem por
  padrão; nenhuma clínica existente é afetada até configurar um valor
  maior que zero.
- `servicos_prestados` nullable, mesmo padrão de `base_conhecimento.tags`
  (array de texto simples, sem estrutura adicional).
- `promptCustomizado` e `horarioFuncionamento` (jsonb) já existem na
  tabela — sem mudança de schema, só passam a ser lidos/gravados de
  verdade pela primeira vez. `horarioFuncionamento` guarda um array com
  um bloco por dia da semana, no mesmo formato que a tela mockada já
  usa: `{ dia: string, ativo: boolean, abertura: string, fechamento:
  string }[]`.

## Regras de negócio

- **Duração padrão configurável**: `verificarConflito`/
  `verificarDisponibilidade` (em `server/src/routes/agendamentos.ts`)
  deixam de usar a constante `DURACAO_PADRAO_MINUTOS`; passam a receber
  `duracaoMinutos: number` como parâmetro. `POST`/`PATCH` de
  agendamentos buscam `clinicas.duracaoPadraoMinutos` (uma query dentro
  da mesma `withClinicaContext`) antes de rodar as checagens de
  conflito/disponibilidade, e usam esse valor tanto para calcular a
  janela de conflito quanto para o cálculo de "cabe dentro do bloco de
  disponibilidade".
- **Antecedência mínima**: `POST /painel/agendamentos` (e `PATCH`
  quando `dataHora` muda) passam a rejeitar (`400`) uma `dataHora`
  menor que `agora + antecedenciaMinimaHoras`. Mensagem específica:
  "Agendamento precisa ser feito com pelo menos X hora(s) de
  antecedência". Quando `antecedenciaMinimaHoras = 0` (padrão), a
  checagem é pulada inteiramente.
- Mudar a duração padrão ou a antecedência mínima **não** revalida
  agendamentos já existentes — só passa a valer para novos
  agendamentos/edições de data a partir do momento da mudança (mesma
  filosofia da Agenda por Profissional: nunca revalida retroativamente
  o que já foi salvo).
- `servicosPrestados`, `promptCustomizado` e `horarioFuncionamento` são
  dados que alimentam o contexto do agente de IA no WhatsApp — nenhuma
  validação de agendamento depende deles neste ciclo; a integração do
  agente com `promptCustomizado` já existe e não é alterada.

## Arquitetura

**Backend:**
- Novo arquivo `server/src/routes/clinica.ts` (mesmo padrão de um
  router por domínio já usado em `profissionais.ts`/`agendamentos.ts`/
  `base-conhecimento.ts`), montado em `/painel/clinica`:
  - `GET /`: retorna `nome`, `tipo`, `telefoneWhatsapp` (somente
    leitura), `promptCustomizado`, `horarioFuncionamento`,
    `duracaoPadraoMinutos`, `antecedenciaMinimaHoras`,
    `servicosPrestados` da clínica autenticada.
  - `PATCH /`: aceita atualização parcial de `nome`, `tipo`,
    `promptCustomizado`, `horarioFuncionamento`,
    `duracaoPadraoMinutos`, `antecedenciaMinimaHoras`,
    `servicosPrestados` — nunca `telefoneWhatsapp`. Valida `tipo`
    (mesmo enum já usado na UI: `odontologica`/`estetica`/`outro`),
    `duracaoPadraoMinutos > 0`, `antecedenciaMinimaHoras >= 0`,
    `horarioFuncionamento` como array de blocos
    `{dia, ativo, abertura, fechamento}` válidos.
  - Ambas as rotas rodam dentro de `withClinicaContext`, filtram por
    `eq(clinicas.id, clinicaId)` — é uma linha só por clínica, sem `:id`
    na URL.
- `server/src/routes/agendamentos.ts`: `verificarConflito`/
  `verificarDisponibilidade` passam a receber `duracaoMinutos: number`
  como parâmetro; `POST`/`PATCH` buscam `clinicas.duracaoPadraoMinutos`
  e `clinicas.antecedenciaMinimaHoras` antes de rodar as checagens
  existentes, com a checagem de antecedência mínima rodando antes das
  de conflito/disponibilidade.

**Painel:**
- Novo `painel/src/lib/api/configuracoes.ts` (mesmo padrão dos outros
  módulos: tipos + `tratarResposta` com propagação de erro específico
  do backend + `fetchConfiguracoes`/`salvarConfiguracoes`),
  substituindo `lib/mock-data/configuracoes.ts` (removido).
- `ConfiguracoesView` reescrito: busca os dados reais no mount
  (loading/erro, redireciona em `SessaoExpiradaError`, mesmo padrão de
  `CalendarioMensal`/`ProfissionaisCard`), estado local editável
  inicializado com a resposta, `handleSalvar` chama o PATCH com todos
  os campos editáveis de uma vez (um único botão "Salvar alterações",
  como já é hoje), guarda de duplo-clique (`salvando`) enquanto salva.
- Novo campo "Serviços prestados": um único `Input` de texto separado
  por vírgula (mesmo padrão já usado em `tags` na Base de
  Conhecimento), convertido para `string[]` ao salvar.
- `horario-dia-row.tsx` só troca a origem do tipo `HorarioDia` (de
  `lib/mock-data/configuracoes` para `lib/api/configuracoes`) — sem
  mudança de comportamento.
- `ProfissionaisCard` não muda (já está com dados reais desde o ciclo
  anterior).

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos, mais verificação manual real contra o Postgres local (já
rodando nesta máquina):

- Abrir Configurações, editar nome/tipo/prompt/horário/duração/
  antecedência/serviços, salvar, recarregar a página e confirmar que os
  dados persistiram (não voltaram ao mock).
- Mudar a duração padrão para um valor diferente de 30 (ex.: 45) e
  confirmar que a Agenda por Profissional passa a rejeitar um segundo
  agendamento a menos de 45 min do primeiro (e aceita um a exatamente
  45 min).
- Configurar antecedência mínima (ex.: 2 horas) e confirmar que tentar
  agendar para daqui a 30 minutos retorna o erro específico de
  antecedência.
- Com antecedência mínima em 0 (padrão), confirmar que agendar para
  daqui a 5 minutos continua funcionando normalmente (não regride o
  comportamento atual).
