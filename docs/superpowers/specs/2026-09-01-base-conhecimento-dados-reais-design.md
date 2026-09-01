# Base de Conhecimento com Dados Reais

## Contexto

Próximo sub-projeto da integração entre o Painel do Dono e o backend,
depois do Dashboard, da Agenda e da ativação do RLS. A tela de Base de
Conhecimento hoje é 100% mockada (array estático em memória, editado
via `useState` local). Este ciclo troca isso por CRUD real contra
Postgres.

Diferente da Agenda, não há mismatch de schema a resolver: a tabela
`base_conhecimento` (`server/src/db/schema.ts`) já espelha exatamente
o formato do mock (`titulo`, `conteudo`, `tags`). O RLS já está ativo
para essa tabela desde o ciclo anterior (`db/migrations/0001_init.sql`
+ `0003_rls_role.sql`), incluindo o grant de `DELETE` para a role
`duplla_app`.

## Escopo

- Endpoint `GET /painel/base-conhecimento` (autenticado) listando os
  itens da clínica.
- `POST /painel/base-conhecimento` — cria item (`titulo`, `conteudo`,
  `tags`).
- `PATCH /painel/base-conhecimento/:id` — atualização parcial.
- `DELETE /painel/base-conhecimento/:id` — remove a linha de verdade
  (sem soft-delete — a tabela não tem coluna de status, e não há
  necessidade de histórico de itens removidos).
- Painel busca/muta dados reais via um módulo de API novo, seguindo o
  mesmo padrão dos ciclos anteriores (`SessaoExpiradaError`,
  `withClinicaContext` no backend).

Fora de escopo: qualquer mudança de schema; busca/filtro/paginação
(volume esperado de itens é pequeno, lista completa é suficiente,
mesmo padrão de `leads.ts`); alteração de layout ou dos componentes
visuais existentes (card/dialog) além da troca de fonte de dados.

## Modelo de dados e regras

Sem mudança de schema. Reaproveita `base_conhecimento`, já existente e
já com RLS ativo.

- Todas as consultas/mutações filtradas por `clinica_id` da clínica
  logada (`req.clinicaId`, via `requireAuth`), rodando dentro de
  `withClinicaContext` (`server/src/db/tenant-context.ts`, já criado
  no ciclo de RLS).
- `tags` é `text[]` nullable no schema — o frontend sempre envia um
  array (possivelmente vazio), nunca `null`, mantendo compatibilidade
  com o tipo `string[]` já usado no mock.
- Criação e atualização exigem `titulo` e `conteudo` não vazios
  (mesma validação que já existe no formulário do frontend, replicada
  no backend como defesa mínima de entrada).

## Arquitetura

**Backend:**
- `server/src/routes/base-conhecimento.ts` (novo router, montado em
  `/painel/base-conhecimento`, todas as rotas com `requireAuth` +
  `withClinicaContext`):
  - `GET /` → `{ id, titulo, conteudo, tags }[]`.
  - `POST /` → body `{ titulo, conteudo, tags }` → `{ id: string }`
    (201).
  - `PATCH /:id` → body parcial `{ titulo?, conteudo?, tags? }` →
    `{ id: string }`.
  - `DELETE /:id` → `{ id: string }` (200) ou 404 se não encontrado
    (verificando posse pela clínica, mesmo padrão de
    `agendamentos.ts`).

**Painel:**
- `painel/src/lib/api/base-conhecimento.ts` (novo) — tipo
  `ItemConhecimento` (`id`, `titulo`, `conteudo`, `tags`);
  `fetchItensConhecimento()`, `criarItemConhecimento(payload)`,
  `atualizarItemConhecimento(id, payload)`,
  `excluirItemConhecimento(id)`; mesmo padrão de
  `SessaoExpiradaError`/tratamento de 401 já usado nos módulos
  anteriores.
- `painel/src/components/base-conhecimento/base-conhecimento-view.tsx`
  — passa a buscar os itens no mount (padrão client component +
  `useEffect`, mesmo de `CalendarioMensal`/`DashboardView`), com estado
  de loading/erro, e a chamar as funções de API reais em vez de mutar
  um array local em memória.
- `item-conhecimento-card.tsx`, `item-conhecimento-form-dialog.tsx`,
  `excluir-item-alert-dialog.tsx` — só trocam o import do tipo
  `ItemConhecimento` (de `@/lib/mock-data/base-conhecimento` para
  `@/lib/api/base-conhecimento`), sem mudança de lógica interna.
- Remove `painel/src/lib/mock-data/base-conhecimento.ts` (mock
  estático apagado, sem sobra).

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build` nos dois
projetos. Verificação manual (depende de Docker, adiada para o
usuário): subir Postgres, rodar migrations, logar, criar/editar/
excluir itens na Base de Conhecimento e confirmar que persistem entre
recarregamentos de página e que o `DELETE` remove a linha do banco de
verdade.
