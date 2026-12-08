# Cérebro do Agente

## Contexto

Segundo sub-projeto da iniciativa "Agente de IA no WhatsApp", depois da
Fundação WhatsApp (já implementada, testada de ponta a ponta com
credenciais reais da Meta — envio e recebimento de mensagem
funcionando). Hoje o webhook recebe, valida e salva a mensagem do
paciente em `conversas`, mas nada responde — esse ciclo constrói a
peça que falta: a IA que lê a mensagem, decide o que fazer, e
responde (incluindo agendar consultas de verdade). Um terceiro
sub-projeto ("Leads/Conversas no painel") cobre a tela de conversas e
a fila de atendimento humano — fora de escopo aqui.

## Escopo

- Depois que `POST /webhook` salva a mensagem recebida e responde
  `200` pra Meta, dispara (sem esperar) o processamento da IA pra
  aquele lead.
- O agente usa Claude (Anthropic, modelo Sonnet) com acesso a três
  ferramentas:
  - **`consultar_disponibilidade`**: lista horários livres de um
    profissional num dia, calculados a partir dos blocos de
    disponibilidade já cadastrados menos os agendamentos que já
    existem.
  - **`criar_agendamento`**: cria o agendamento de verdade,
    reaproveitando as mesmas checagens de conflito/disponibilidade/
    antecedência já usadas no painel.
  - **`escalar_para_humano`**: marca o lead como "aguardando
    atendimento humano" quando o agente não sabe responder.
- Contexto que o agente sempre recebe (sem precisar de ferramenta):
  prompt customizado da clínica, horário de funcionamento, serviços
  prestados, lista de profissionais/especialidades, data/hora atual, e
  o histórico da conversa daquele lead.
- Depois de escalado, o lead para de receber resposta automática — só
  fica salvo em Conversas até um humano resolver (a tela pra isso é o
  sub-projeto 3; por enquanto a reativação é manual/direto no banco).
- Agendamentos criados pelo agente ficam marcados com
  `origem: "agente_ia"`.

Fora de escopo: cancelar/remarcar pelo WhatsApp (só criar); fila/retry
se o processo cair no meio do processamento (sem infraestrutura de
fila ainda); mensagens que não são texto (já ignoradas desde a
Fundação WhatsApp); tela de Conversas/fila de atendimento humano no
painel (sub-projeto 3).

## Modelo de dados

```sql
ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS origem TEXT;
```

- `agendamentos.origem` (nullable) — `"agente_ia"` quando criado pela
  ferramenta `criar_agendamento`; `null`/ausente pra agendamentos
  criados manualmente no painel (mesmo padrão que `leads.origem` já
  usa).
- `leads.status` não muda de schema (já é `text` livre) — ganha um
  novo valor possível na prática: `"aguardando_humano"`.
- Nenhuma mudança em `conversas` — o histórico já salvo (`papel`
  `user`/`assistant`) é exatamente o que vira o histórico de mensagens
  mandado pra IA.

## Regras de negócio

- **Disparo**: depois que `POST /webhook` salva a mensagem do paciente
  e responde `200`, o processamento da IA roda em seguida (sem o
  webhook esperar) — se o processo cair no meio, a mensagem já está
  salva em `conversas`, só a resposta automática que não sai.
- **Portão de escalada**: antes de chamar a IA, checa `leads.status`.
  Se já for `"aguardando_humano"`, não chama a IA — só a mensagem
  recebida fica salva, sem resposta automática.
- **Contexto enviado à IA a cada chamada**: prompt customizado da
  clínica, horário de funcionamento, serviços prestados, duração
  padrão da consulta, lista de profissionais ativos com especialidade,
  data/hora atual, e as últimas mensagens da conversa daquele lead
  (mais recente por último).
- **Loop de ferramentas**: a IA pode chamar as três ferramentas várias
  vezes antes de dar a resposta final em texto — com um limite de
  segurança (5 chamadas de ferramenta) pra nunca ficar num loop
  infinito. Assim que a IA responde só com texto (sem pedir mais
  ferramentas), essa é a resposta final.
- **`consultar_disponibilidade(profissionalId, data)`**: calcula os
  horários livres daquele dia — pega os blocos de disponibilidade do
  profissional, subtrai os agendamentos que já existem (não
  cancelados) naquele dia, e devolve os horários vagos em intervalos
  do tamanho da duração padrão da consulta.
- **`criar_agendamento(profissionalId, dataHora, observacoes?)`**:
  roda exatamente as mesmas checagens já usadas no painel (profissional
  ativo, conflito, disponibilidade, antecedência mínima) antes de
  inserir. O `leadId` nunca vem da IA — é sempre o lead da própria
  conversa. Grava `origem: "agente_ia"`.
- **`escalar_para_humano(motivo)`**: marca o lead como
  `"aguardando_humano"`. A IA ainda deve mandar uma última mensagem de
  texto avisando o paciente (ex.: "vou verificar e te retorno") antes
  de parar.
- **Falha inesperada**: se o processamento falhar de um jeito não
  previsto, o lead também é marcado como `"aguardando_humano"`
  automaticamente — assim ninguém fica esperando resposta pra sempre
  sem a clínica saber.
- **A IA nunca inventa**: o prompt do sistema deixa explícito que
  preço/serviço só pode vir do que está em `servicosPrestados`, e que
  nenhum horário pode ser oferecido sem antes ter sido confirmado como
  livre via `consultar_disponibilidade`.

## Arquitetura

**Backend:**
- `server/src/routes/agendamentos.ts` passa a exportar
  `verificarConflito`, `verificarDisponibilidade` e
  `buscarConfiguracoesAgenda` (hoje privados do arquivo) — o agente
  reaproveita exatamente essas funções, sem duplicar a lógica de
  conflito/disponibilidade/antecedência.
- Novo `server/src/lib/agente.ts`:
  - `processarMensagemAgente(clinicaId, leadId, telefone)`: monta o
    contexto (config da clínica, profissionais ativos, histórico de
    `conversas`), chama a Anthropic (Sonnet) com as 3 ferramentas, roda
    o loop de tool-calling (até 5 chamadas), e manda a resposta final
    via `enviarMensagemWhatsapp` (já existente).
  - `consultarDisponibilidade(profissionalId, data)`: calcula horários
    livres — blocos de disponibilidade do profissional naquele dia da
    semana, menos os agendamentos não cancelados daquele dia, fatiados
    em blocos do tamanho da duração padrão da clínica.
  - Ferramenta `criar_agendamento` chama `verificarConflito`/
    `verificarDisponibilidade` (importadas) antes de inserir, com
    `leadId` sempre vindo do contexto da conversa e
    `origem: "agente_ia"`.
  - Ferramenta `escalar_para_humano` só faz um
    `UPDATE leads SET status = 'aguardando_humano'`.
- `server/src/routes/webhook.ts`: depois de salvar as mensagens
  recebidas, responde `200` pra Meta **primeiro**, e só depois chama
  `processarMensagemAgente` pra cada mensagem (sem `await` bloqueando a
  resposta — com `.catch()` pra não derrubar o processo se der erro).

**Painel:** nenhuma mudança — isso é 100% backend. A tela de Conversas
pra visualizar/gerenciar isso fica pro sub-projeto 3.

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build`, mais
verificação manual real:

- **Preparação**: subir o túnel ngrok e reconfigurar o "URL de
  callback" no painel da Meta (a URL muda a cada sessão nova de
  túnel).
- **Responder dúvida simples**: mandar "Qual o horário de
  funcionamento?" pelo WhatsApp e confirmar que a resposta reflete o
  que está cadastrado em Configurações.
- **Agendar de ponta a ponta**: pedir pra marcar uma consulta;
  confirmar que o agente consulta disponibilidade antes de propor
  horário, cria o agendamento de verdade (visível na Agenda do painel,
  com `origem: "agente_ia"`), e confirma pro paciente.
- **Conflito**: tentar marcar um horário já ocupado e confirmar que o
  agente percebe e oferece outro.
- **Escalar**: perguntar algo fora do escopo e confirmar que o agente
  avisa que vai verificar, marca o lead como `"aguardando_humano"`, e
  que uma mensagem seguinte desse mesmo paciente não gera nova
  resposta automática.
