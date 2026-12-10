# Server — duplla-clinicas

## Autenticação

Login via `POST /auth/login` (`{ email, senha }`), sessão em cookie
`httpOnly` (`duplla_session`, JWT, expira em 7 dias). `POST /auth/logout`
limpa o cookie. Rotas de `/painel/*` exigem sessão válida via a
middleware `requireAuth`.

### Clínica de desenvolvimento

Depois de rodar as migrations (`pnpm migrate`), rode `pnpm seed` para
criar a clínica de teste:

- E-mail: `dona@clinicasorriso.com.br`
- Senha: `duplla123`

O seed agora também insere leads, conversas e agendamentos de exemplo para a clínica de desenvolvimento (apenas na primeira execução — se já existir algum lead para essa clínica, essa etapa é pulada). Isso faz o Dashboard mostrar métricas reais (não zeradas) assim que você fizer login.

### Verificar o Dashboard com dados reais

1. Suba o Postgres via Docker Compose e rode as migrations.
2. Rode `pnpm seed` (dentro de `server/`).
3. Suba o backend (`pnpm dev` em `server/`) e o painel (`pnpm dev` em `painel/`).
4. Faça login com `dona@clinicasorriso.com.br` / `duplla123`.
5. Confira que o Dashboard mostra números reais (não mockados, não zerados) e que eles batem com os dados inseridos pelo seed — por exemplo, "Agendamentos do dia" deve refletir o agendamento de hoje às 15h do lead Diego Martins.

### Agenda com dados reais

Além do dashboard, a tela de Agenda do painel agora usa dados reais:
`GET /painel/leads` lista os leads da clínica, e `GET/POST/PATCH
/painel/agendamentos` listam por mês, criam e atualizam agendamentos
(incluindo "excluir", que marca `status = "cancelado"` em vez de
remover a linha).

### Verificar a Agenda com dados reais

1. Com o Postgres, o backend e o painel já rodando (mesmos passos da
   checklist do Dashboard) e login feito, abra a tela Agenda.
2. Confirme que os agendamentos inseridos pelo seed aparecem no
   calendário do mês correspondente.
3. Clique em um dia, depois em "Novo agendamento": crie um agendamento
   escolhendo um lead existente, e outro cadastrando um lead novo.
   Confirme que ambos aparecem no calendário depois de salvar.
4. Edite um agendamento (mude data/hora, observações e status para
   "Concluído") e confirme que a mudança aparece no calendário.
5. Exclua um agendamento e confirme, direto no banco
   (`SELECT status FROM agendamentos WHERE id = '...'`), que a linha
   continua existindo com `status = 'cancelado'` — não foi removida.

### RLS (Row Level Security) ativo

A partir da migration `0003_rls_role.sql`, a aplicação conecta ao
Postgres como a role restrita `duplla_app` (via `APP_DATABASE_URL`),
sem privilégio de superusuário — o isolamento entre clínicas passa a
ser garantido também pelo banco, não só pelo filtro `WHERE clinica_id
= ?` em cada query. `DATABASE_URL` (superusuário) continua existindo,
mas só é usado por `pnpm migrate`.

A senha padrão da role (`duplla_app_dev_password`, definida na própria
migration) é um valor de desenvolvimento — troque antes de qualquer
ambiente real. Diferente do `JWT_SECRET` (que é só uma variável de
ambiente lida em runtime), a senha da role já foi gravada no banco
pela migration, então trocar exige rodar um comando SQL como
superusuário (via `DATABASE_URL`) além de atualizar `APP_DATABASE_URL`:

```sql
ALTER ROLE duplla_app WITH PASSWORD 'nova-senha-forte-aqui';
```

Depois de rodar isso, atualize `APP_DATABASE_URL` no `.env` do
ambiente real para usar a nova senha.

### Verificar o RLS

1. Rode `pnpm migrate` (aplica também a nova migration `0003_rls_role.sql`).
2. Defina `APP_DATABASE_URL` no seu `.env` (veja `.env.example`).
3. Rode `pnpm seed` — deve funcionar normalmente. Se a policy estiver
   mal configurada, o seed falha aqui. **Atenção:** essa checagem só é
   significativa num banco onde a clínica de dev ainda não tem leads
   (banco recém-criado, ou depois de um
   `TRUNCATE leads, conversas, agendamentos CASCADE;` rodado como
   superusuário) — o seed é idempotente e pula a inserção de dados de
   negócio se a clínica já tiver pelo menos 1 lead, então rodar
   `pnpm seed` de novo num banco já semeado não testa nada sobre o RLS.
4. Suba o backend e o painel, faça login, confirme que Dashboard e
   Agenda continuam mostrando os dados certos.
5. Teste de isolamento (positivo e negativo): conecte via `psql` como
   `duplla_app`
   (`psql "postgres://duplla_app:duplla_app_dev_password@localhost:5432/duplla_clinicas"`)
   e rode, TUDO dentro da mesma transação (o `set_config(..., true)` só
   vale enquanto ela estiver aberta — testar em instruções separadas no
   modo autocommit do psql sempre dá zero linhas e não prova nada):
   ```sql
   BEGIN;
   SELECT set_config('app.clinica_id', '<uuid real da clínica de dev>', true);
   SELECT count(*) FROM leads;   -- deve ser > 0 (prova que o RLS deixa passar a clínica certa)
   SELECT set_config('app.clinica_id', '00000000-0000-0000-0000-000000000000', true);
   SELECT count(*) FROM leads;   -- deve ser 0 (prova o isolamento)
   ROLLBACK;
   ```
   O `<uuid real da clínica de dev>` é o `id` da clínica criada pelo
   seed (`SELECT id FROM clinicas WHERE email = 'dona@clinicasorriso.com.br';`,
   rodando como o usuário superusuário via `DATABASE_URL`, já que
   `clinicas` não tem RLS). O `ROLLBACK` no final é só para não deixar
   a sessão pendurada — nenhuma escrita foi feita.

### Base de Conhecimento com dados reais

A tela de Base de Conhecimento do painel agora usa dados reais:
`GET/POST/PATCH/DELETE /painel/base-conhecimento` listam, criam,
atualizam e excluem itens (título, conteúdo, tags). Diferente da
Agenda, a exclusão aqui é definitiva (`DELETE` de verdade) — não há
conceito de status/soft-delete nessa tabela.

### Verificar a Base de Conhecimento com dados reais

1. Com o Postgres, o backend e o painel já rodando (mesmos passos das
   checklists anteriores) e login feito, abra a tela Base de
   Conhecimento.
2. Crie um item novo (título, conteúdo, tags) e confirme que aparece
   na lista depois de salvar.
3. Edite o item (mude título, conteúdo e tags) e confirme que a
   mudança aparece na lista.
4. Exclua o item e confirme, direto no banco
   (`SELECT * FROM base_conhecimento WHERE id = '...'`), que a linha
   foi removida de verdade (diferente da Agenda, aqui não sobra
   nenhuma linha marcada como excluída).

### Profissionais e especialidades

A tela Configurações do painel agora tem uma seção de cadastro de
profissionais com dados reais: `GET/POST/PATCH /painel/profissionais`
listam, criam e atualizam profissionais (nome, especialidade, e
blocos de disponibilidade semanal — um profissional pode ter vários
blocos no mesmo dia). "Excluir" um profissional marca `ativo = false`
em vez de remover o cadastro — o restante da tela Configurações
continua mockado por enquanto.

### Verificar o cadastro de profissionais

1. Com o Postgres, o backend e o painel já rodando e login feito,
   abra Configurações e localize a seção "Profissionais".
2. Crie um profissional com pelo menos dois blocos de horário no
   mesmo dia da semana (ex.: terça de manhã e terça à noite) e
   confirme que ambos aparecem no resumo da lista depois de salvar.
3. Edite o profissional (mude nome, especialidade e os horários) e
   confirme que a mudança aparece na lista.
4. Desative o profissional e confirme que o badge muda para
   "Inativo"; reative e confirme que volta para "Ativo".
5. Confirme direto no banco
   (`SELECT * FROM profissionais; SELECT * FROM profissional_disponibilidade;`)
   que os dados batem com o que foi feito na tela.

### Agenda por profissional

Agendamentos agora precisam de um profissional (`profissionalId`,
obrigatório em `POST /painel/agendamentos`). O backend calcula uma
janela fixa de 30 minutos por agendamento e rejeita (`409`) duas
situações: conflito de horário com outro agendamento não-cancelado
do mesmo profissional, e horário fora dos blocos de disponibilidade
cadastrados do profissional. `PATCH /painel/agendamentos/:id` revalida
as duas coisas sempre que `dataHora` ou `profissionalId` mudam —
inclusive em agendamentos antigos (sem profissional), que passam a
exigir um profissional para ter a data alterada.

### Verificar a Agenda por profissional

1. Com o Postgres, o backend e o painel já rodando e login feito, vá
   em Configurações e cadastre um profissional de teste com um único
   bloco de disponibilidade (ex.: terça-feira, 09:00–12:00).
2. Na Agenda, tente criar um agendamento com esse profissional numa
   terça-feira às 08:00 (fora do bloco) — confirme que aparece o erro
   "Fora do horário de atendimento do profissional" (409).
3. Crie um agendamento válido dentro do bloco (ex.: terça 09:00).
   Tente criar um segundo agendamento com o mesmo profissional às
   09:15 (menos de 30 min de diferença) — confirme o erro "Profissional
   já tem agendamento nesse horário" (409).
4. Crie um terceiro agendamento às 09:45 (30 min de diferença exata do
   primeiro) — confirme que é aceito (sem conflito).
5. Abra o dia na Agenda e confirme que os agendamentos aparecem
   agrupados por profissional.

### Configurações da clínica

`GET`/`PATCH /painel/clinica` leem e gravam os dados editáveis da
clínica autenticada: nome, tipo, prompt customizado, horário de
funcionamento, serviços prestados, duração padrão da consulta e
antecedência mínima para agendar. `duracaoPadraoMinutos` (default 30)
e `antecedenciaMinimaHoras` (default 0) alimentam diretamente as
checagens de conflito/disponibilidade/antecedência da Agenda por
Profissional — mudar esses valores não revalida agendamentos já
existentes, só passa a valer a partir da mudança.

### Verificar Configurações da clínica

1. Com Postgres, backend e painel rodando e login feito, abra
   Configurações e confirme que os campos carregam com dados reais
   (não mais o mock).
2. Mude a duração padrão da consulta para 45 minutos e salve. Na
   Agenda, confirme que dois agendamentos com 30 min de diferença para
   o mesmo profissional agora dão conflito (`409`), e que 45 min de
   diferença exata é aceito.
3. Mude a antecedência mínima para 2 horas e salve. Tente criar um
   agendamento para daqui a 30 minutos — confirme o erro específico de
   antecedência (`400`).
4. Volte a antecedência mínima para 0 e confirme que agendar para
   daqui a 5 minutos volta a funcionar normalmente.

### Fundação WhatsApp

Cada clínica conecta seu próprio número do WhatsApp Business
(`whatsappPhoneNumberId`/`whatsappAccessToken`, configuráveis em
Configurações — o token nunca é reexibido depois de salvo).
`POST /webhook` valida a assinatura da Meta (`WHATSAPP_APP_SECRET`),
identifica a clínica pelo `phone_number_id` recebido, e salva
mensagens de texto em `conversas` (criando o lead se for a primeira
vez que aquele telefone escreve). Reentregas do mesmo `wamid` pela
Meta não duplicam a mensagem. Ainda não há resposta automática — isso
é o próximo sub-projeto ("Cérebro do agente"). Sem credenciais reais
da Meta configuradas ainda; o botão "Enviar mensagem de teste" em
Configurações serve para validar a conexão assim que houver.

### Verificar a Fundação WhatsApp

1. Com Postgres e backend rodando, e um `WHATSAPP_APP_SECRET` de teste
   no `server/.env`, simule um payload de mensagem da Meta (ver Task 3
   do plano `docs/superpowers/plans/2026-09-03-fundacao-whatsapp.md`
   para o formato exato) contra `POST /webhook`, com uma assinatura
   HMAC-SHA256 válida — confirme que a mensagem é salva em `conversas`
   e um lead é criado.
2. Reenvie o mesmo payload (mesmo `wamid`) — confirme que não duplica.
3. Envie com um `phone_number_id` desconhecido — confirme que é
   ignorado (`200`, nada salvo).
4. Envie sem assinatura válida — confirme `401`.
5. Em Configurações, preencha `phone_number_id`/token e confirme que
   persiste sem nunca reexibir o token depois de salvo.
6. Quando houver credenciais reais da Meta: use "Enviar mensagem de
   teste" e confirme que a mensagem chega no WhatsApp de verdade.

### Cérebro do agente

Depois que `POST /webhook` salva a mensagem recebida e responde `200`
para a Meta, o processamento da IA roda em seguida (sem bloquear a
resposta). O agente (Claude/Anthropic, modelo `claude-sonnet-5`) recebe
como contexto o prompt customizado, horário de funcionamento, serviços
prestados, profissionais ativos e o histórico da conversa, e pode
chamar três ferramentas: `consultar_disponibilidade`,
`criar_agendamento` (sempre reaproveitando as mesmas checagens de
conflito/disponibilidade/antecedência já usadas no painel, grava
`origem: "agente_ia"`) e `escalar_para_humano` (marca
`leads.agente_pausado = true` — a partir daí o lead para de receber
resposta automática até um humano retomar o agente). Qualquer erro
inesperado no processamento também escala para humano automaticamente.
Reativar a resposta automática não é mais manual no banco: desde o
sub-projeto "Conversas no painel" (abaixo), isso é feito pelo botão
"Retomar agente" na tela de Conversas do painel.

### Verificar o Cérebro do Agente

1. Reconecte o túnel ngrok e atualize o "URL de callback" no painel da
   Meta (a URL muda a cada sessão nova de túnel — ver
   `docs/superpowers/specs/2026-09-03-fundacao-whatsapp-design.md`
   para o passo a passo original).
2. Mande "Qual o horário de funcionamento?" pelo WhatsApp e confirme
   que a resposta reflete o que está cadastrado em Configurações.
3. Peça pra marcar uma consulta; confirme que o agente consulta
   disponibilidade antes de propor horário, cria o agendamento de
   verdade (visível na Agenda do painel, com `origem: "agente_ia"` no
   banco), e confirma pro paciente.
4. Tente marcar um horário já ocupado e confirme que o agente percebe
   e oferece outro.
5. Pergunte algo fora do escopo (ex.: uma reclamação) e confirme que o
   agente avisa que vai verificar, marca o lead como pausado
   (`SELECT agente_pausado FROM leads WHERE id = '...'` deve retornar
   `true`), e que uma mensagem seguinte desse mesmo paciente não gera
   nova resposta automática. Para reativar, use o botão "Retomar
   agente" na tela de Conversas do painel (ver seção seguinte) — não é
   mais necessário editar o banco manualmente.

### Conversas no painel

A tela de Conversas do painel (`/conversas`) mostra as conversas reais
de todas as clínicas: `GET /painel/conversas` lista um resumo por lead
(status, última mensagem, janela de 24h) e `GET
/painel/conversas/:leadId` traz o histórico completo de mensagens de
um lead. `POST /painel/conversas/:leadId/pausar` e `.../retomar`
alternam `leads.agente_pausado`. `POST
/painel/conversas/:leadId/mensagens` permite que um atendente humano
responda manualmente pelo WhatsApp — só funciona se o agente estiver
pausado (`409` caso contrário) e dentro da janela de 24h da Meta: como
em qualquer integração do WhatsApp Business, só é possível iniciar
contato por mensagem de template fora dessa janela, então o envio de
texto livre exige que o paciente tenha escrito há menos de 24h
(`409` se a janela expirou). O card "Destaque" do Dashboard reaproveita
os mesmos dados de `GET /painel/conversas`.

### Verificar Conversas no painel

Sem testes automatizados novos além de `pnpm typecheck`/`pnpm build`.
Verificação manual real, reaproveitando o ambiente (ngrok + WhatsApp
real) já validado no ciclo anterior:

- **Ver conversa real**: abrir a tela de Conversas e confirmar que as
  mensagens reais trocadas nos testes do Cérebro do Agente aparecem
  certinho, com os status corretos.
- **Pausar e responder manualmente**: pausar uma conversa ativa, mandar
  uma mensagem pelo painel, confirmar que ela chega de verdade no
  WhatsApp (celular) e fica salva como `"clinica"` na conversa.
- **Bloqueio sem pausa**: tentar mandar mensagem numa conversa que não
  está pausada e confirmar o `409`.
- **Retomar**: retomar o agente numa conversa pausada, mandar uma nova
  mensagem pelo WhatsApp (paciente) e confirmar que a IA volta a
  responder automaticamente.
- **Janela expirada**: forçar a última mensagem do lead a ter mais de
  24h (ajustando `created_at` direto no banco) e confirmar que o campo
  de texto fica desabilitado com o aviso, e que a rota de envio
  manual retorna `409`.
- **Dashboard**: confirmar que o card "Destaque" mostra os mesmos dados
  reais da tela de Conversas.

### Robustez para produção (rate limiting, limite de agendamentos, fuso)

Quatro ajustes de robustez pensando em lançar para clínicas reais:

- **Rate limiting do agente de IA**: `server/src/lib/rate-limiter.ts`
  implementa uma janela deslizante simples em memória. `agente.ts`
  limita o processamento de mensagens a 15 por lead/minuto e 120 por
  clínica/minuto; ao exceder, a mensagem do paciente fica salva
  normalmente (o `webhook.ts` já grava antes de chamar o agente), mas o
  agente não chama a Anthropic nem responde — só loga um aviso. Protege
  contra custo/abuso de um número específico ou de uma clínica inteira.
- **Limite de agendamentos futuros por lead**: `contarAgendamentosFuturos`
  e `LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD` (= 3) em
  `server/src/routes/agendamentos.ts` bloqueiam a criação de um novo
  agendamento (`409` na rota manual, mensagem explicativa pela IA) quando
  o lead já tem esse número de agendamentos futuros não cancelados.
  Vale tanto para o agendamento manual (painel) quanto para o criado
  pelo agente de IA.
- **SDK da Anthropic**: atualizado de `^0.32.1` para `1.19.0`. A
  superfície usada (`messages.create`, tool calling clássico, sem
  streaming) não teve breaking changes — typecheck limpo sem nenhuma
  alteração de código além da versão no `package.json`.
- **Fuso horário**: `server/src/index.ts` fixa
  `process.env.TZ = "America/Sao_Paulo"` como a primeira linha do
  processo. Antes disso, todo o código de disponibilidade/agenda
  (`agendamentos.ts`, `agente-ferramentas.ts`) dependia implicitamente
  de o processo Node já estar rodando nesse fuso — o que é verdade em
  desenvolvimento, mas não é garantido numa hospedagem em produção
  (muitos provedores usam UTC por padrão). Não resolve clínicas em
  fusos diferentes entre si (não é o caso hoje — YAGNI).

### Verificar a robustez para produção

Sem testes automatizados novos além de `pnpm typecheck`/`pnpm build`
(já confirmados limpos). Verificação manual:

- **Rate limit**: mandar mais de 15 mensagens pelo mesmo número de
  WhatsApp em menos de um minuto e confirmar nos logs do servidor o
  aviso `limite de mensagens do agente atingido` a partir da 16ª.
- **Limite de agendamentos**: com um lead de teste, criar 3 agendamentos
  futuros e confirmar que o 4º é bloqueado — tanto pedindo pela IA no
  WhatsApp (ela deve explicar o motivo) quanto tentando pelo painel
  (deve retornar `409`).
- **Fuso**: rodar `node -e "console.log(new Date().toString())"` dentro
  de `server/` e confirmar que mostra horário de Brasília
  independentemente do fuso do sistema operacional.

### Variáveis de ambiente

Além das já documentadas em `.env.example`, defina `JWT_SECRET` com um
valor aleatório longo antes de rodar em qualquer ambiente real.
