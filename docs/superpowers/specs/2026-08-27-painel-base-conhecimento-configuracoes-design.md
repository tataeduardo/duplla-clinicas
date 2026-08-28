# Painel do Dono — Telas de Base de Conhecimento e Configurações

## Contexto

Quarto e último sub-projeto do frontend do Painel do Dono, fechando as 7
telas do produto (Fundação/Login/Dashboard, Conversas, Templates/Agenda,
e agora Base de Conhecimento/Configurações). Dados mockados nesta etapa,
sem conexão ao `/server`.

## Escopo

**Base de Conhecimento:**
- Lista de itens (título, conteúdo, tags) que alimentam o RAG do agente.
- CRUD completo: criar, editar, excluir (com confirmação) — tudo mockado
  em estado local, sem persistência real.

**Configurações:**
- Formulário de página única: nome da clínica, tipo, número de WhatsApp
  conectado, tom de voz do agente (prompt customizado), regras de
  agendamento (duração padrão + antecedência mínima), horário de
  funcionamento por dia da semana.
- Botão "Salvar alterações" mockado (toast de confirmação, sem
  persistência real).

Fora de escopo: persistência real, validação de negócio complexa,
integração com WhatsApp/Google Calendar, busca/paginação na Base de
Conhecimento.

## Arquitetura

`src/app/(painel)/base-conhecimento/page.tsx` e
`src/app/(painel)/configuracoes/page.tsx` substituem os placeholders "em
breve" da Fundação. Novos componentes shadcn: `AlertDialog` (confirmação
de exclusão) e `Switch` (toggle de dia da semana). `Dialog`, `Select`,
`Textarea`, `Input`, `Button`, `sonner` já existem dos sub-projetos
anteriores. Dados mockados em `src/lib/mock-data/base-conhecimento.ts` e
`src/lib/mock-data/configuracoes.ts` — nenhum dos dois depende do
relógio, então são `const`/objetos estáticos (sem o padrão client-side
por `useEffect` usado em Conversas/Agenda).

## Base de Conhecimento

Campos alinhados ao schema real do backend (`base_conhecimento`: `titulo`,
`conteudo`, `tags` — ver `db/migrations/0001_init.sql`), não aos exemplos
genéricos "serviço/preço/política" do produto (cada item pode representar
qualquer um desses, mas o campo em si é título + texto livre + tags).

- Lista de itens: título, trecho do conteúdo, tags como badges, botões de
  editar/excluir por item.
- Botão "+ Novo item" no topo, abrindo um `Dialog` com formulário (título,
  conteúdo em `Textarea`, tags como input separado por vírgula).
- Editar reabre o mesmo `Dialog`, pré-preenchido.
- Excluir abre um `AlertDialog` de confirmação antes de remover.
- Estado da lista mantido num componente orquestrador client-side
  (`BaseConhecimentoView`), com toast de confirmação a cada ação
  (criar/editar/excluir).

## Configurações

Formulário de página única, mapeado à tabela `clinicas` do backend
(`nome`, `tipo`, `telefone_whatsapp`, `prompt_customizado`,
`horario_funcionamento`):

- Nome da clínica (`Input`).
- Tipo (`Select`: Odontológica / Estética / Outro).
- Número de WhatsApp conectado (exibido com badge "Conectado").
- Tom de voz do agente — `prompt_customizado` (`Textarea`).
- Regras de agendamento: duração padrão da consulta (minutos) e
  antecedência mínima para agendar (horas) — dois campos numéricos
  simples.
- Horário de funcionamento: lista dos 7 dias da semana, cada um com
  `Switch` liga/desliga e campos de horário de abertura/fechamento
  quando ativo.
- Botão "Salvar alterações" — mockado, mostra toast de confirmação, sem
  persistência real.

## Verificação

Sem testes automatizados — mesmo padrão dos sub-projetos anteriores.
Verificação via `pnpm build` (typecheck) e checagem manual: criar, editar
e excluir um item da Base de Conhecimento; alternar dias e horários em
Configurações e salvar, conferindo o toast de confirmação.
