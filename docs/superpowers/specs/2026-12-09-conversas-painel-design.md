# Leads/Conversas no painel

## Contexto

Terceiro sub-projeto da iniciativa "Agente de IA no WhatsApp", depois da
Fundação WhatsApp e do Cérebro do Agente (ambos implementados e
validados com API/WhatsApp reais). Hoje a IA responde, agenda e escala
pra humano (`leads.status = "aguardando_humano"`), mas não existe
nenhuma tela pra visualizar as conversas nem pra um humano assumir o
atendimento — a reativação depois de uma escalada é manual, direto no
banco. O painel já tem uma tela de Conversas **mockada**
(`painel/src/components/conversas/`) com lista, detalhe, bolha de
mensagem, badge de status e badge de janela de 24h — este ciclo conecta
essa tela a dados reais e implementa o controle de pausa/retomada do
agente.

## Escopo

- Conectar a tela de Conversas já existente a dados reais (lista de
  leads/conversas + histórico de mensagens de um lead selecionado),
  substituindo o mock.
- Simplificar os status da conversa, hoje 3 no mock
  (`respondendo`/`pausado`/`aguardando`), para 2 estados reais:
  **Ativo** e **Pausado** — os únicos que o backend de fato controla.
- Botão "Pausar agente" / "Retomar agente" na tela de detalhe,
  gravando/lendo um novo campo `leads.agente_pausado` (substitui o uso
  de `leads.status = "aguardando_humano"`, que hoje conflita com o
  funil de CRM do mesmo campo — ver Modelo de dados).
- Com o agente pausado, o atendente digita uma mensagem no painel e ela
  é enviada de verdade pelo WhatsApp (reaproveitando
  `enviarMensagemWhatsapp`, já existente).
- Janela de 24h do WhatsApp (badge já no mock): calculada a partir da
  última mensagem recebida do paciente. Quando expirada, o campo de
  texto fica desabilitado com um aviso — sem suporte a mensagem de
  template neste ciclo (a clínica ainda não tem template aprovado pela
  Meta).
- Lista de conversas e conversa aberta se atualizam por polling (sem
  WebSocket): lista a cada ~15s, conversa aberta a cada ~5s.
- O card "Destaque" do Dashboard (`conversas-destaque-card.tsx`, já
  mockado) passa a consumir os mesmos dados reais da tela de Conversas.

Fora de escopo: suporte a mensagem de template para janela expirada;
atualização em tempo real via WebSocket; notificações/som; qualquer
mudança na lógica de criação de agendamento ou nas ferramentas da IA
(Cérebro do Agente já implementado); mensagens que não são texto (já
ignoradas desde a Fundação WhatsApp).

## Modelo de dados

```sql
ALTER TABLE leads ADD COLUMN IF NOT EXISTS agente_pausado BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE conversas ADD COLUMN IF NOT EXISTS enviado_por_humano BOOLEAN NOT NULL DEFAULT false;

-- migração dos dados existentes: leads hoje escalados pela IA voltam
-- a ter um status de funil normal, com o estado de pausa isolado no
-- novo campo.
UPDATE leads SET agente_pausado = true, status = 'novo'
WHERE status = 'aguardando_humano';
```

- `leads.agente_pausado` (boolean, default `false`) é o único campo que
  controla se a IA responde automaticamente ou não. `leads.status`
  volta a representar exclusivamente o estágio de funil de CRM
  (`novo`/`qualificado`/`convertido`), sem mais o valor
  `aguardando_humano`.
- `conversas.enviado_por_humano` (boolean, default `false`) distingue,
  dentro das mensagens com `papel = "assistant"`, se foi a IA que
  respondeu (`false`) ou um atendente humano pelo painel (`true`). A UI
  usa isso para rotular a origem da mensagem como `"agente"` ou
  `"clinica"`.
- Nenhuma mudança em `conversas.papel` — continua `"user"`/`"assistant"`.

## Regras de negócio

- **Listagem** (`GET /painel/conversas`): retorna os leads da clínica
  ordenados pela mensagem mais recente (mais recente primeiro), com
  nome, telefone, status derivado (`"ativo"` se
  `agente_pausado = false`, `"pausado"` caso contrário), prévia da
  última mensagem (conteúdo + horário) e a janela de 24h (calculada a
  partir da última mensagem com `papel = "user"` daquele lead; se o
  lead nunca mandou mensagem, a janela não é exibida).
- **Detalhe** (`GET /painel/conversas/:leadId`): todas as mensagens
  daquele lead em ordem cronológica, cada uma com origem derivada:
  `"lead"` (`papel = "user"`), `"agente"` (`papel = "assistant"` e
  `enviado_por_humano = false`), `"clinica"` (`papel = "assistant"` e
  `enviado_por_humano = true`).
- **Pausar** (`POST /painel/conversas/:leadId/pausar`): seta
  `agente_pausado = true`. Idempotente (chamar de novo com já pausado
  não dá erro).
- **Retomar** (`POST /painel/conversas/:leadId/retomar`): seta
  `agente_pausado = false`. Idempotente.
- **Mandar mensagem manual** (`POST /painel/conversas/:leadId/mensagens`):
  - Exige `agente_pausado = true` no lead — senão retorna `409` (não dá
    pra um humano escrever enquanto a IA está no controle).
  - Exige que a janela de 24h ainda esteja aberta — senão retorna `409`
    com uma mensagem explicando que a janela expirou.
  - Envia de verdade via `enviarMensagemWhatsapp` (já existente) e, se
    o envio for bem-sucedido, salva em `conversas` com
    `papel = "assistant"`, `enviado_por_humano = true`.
- **Agente respeita a pausa**: `processarMensagemAgenteInterno` (em
  `agente.ts`) passa a checar `lead.agentePausado === true` como portão
  de saída (no lugar do antigo `status === "aguardando_humano"`) — se
  pausado, a mensagem do paciente é salva normalmente mas a IA não
  responde.
- **Escalada automática seta o novo campo**: a ferramenta
  `escalar_para_humano` e o tratamento de erro inesperado em
  `agente.ts` passam a setar `agente_pausado = true` (no lugar de
  `status = "aguardando_humano"`).
- Todas as rotas novas exigem autenticação (`requireAuth`) e filtram
  por `clinicaId`, seguindo o mesmo padrão de todo o resto do backend
  (`withClinicaContext` + `WHERE` explícito por `id` e `clinicaId`).

## Arquitetura

**Backend:**
- Novo `server/src/routes/conversas.ts` com as 4 rotas acima
  (listagem, detalhe, pausar, retomar, mandar mensagem), registrado em
  `server/src/index.ts`.
- `server/src/lib/agente.ts`: troca a checagem e a escrita de
  `leads.status` por `leads.agentePausado` nos pontos já descritos
  acima (portão de entrada, ferramenta de escalada, catch de erro
  inesperado).
- `server/src/lib/agente-ferramentas.ts`: `escalarParaHumano` passa a
  setar `agentePausado = true` em vez de `status`.
- `server/src/db/schema.ts`: adiciona `agentePausado` em `leads` e
  `enviadoPorHumano` em `conversas`.
- Nenhuma mudança em `enviarMensagemWhatsapp` — reaproveitada como está.

**Frontend:**
- Novo `painel/src/lib/api/conversas.ts`: funções reais
  (`listarConversas`, `buscarConversa`, `pausarAgente`,
  `retomarAgente`, `enviarMensagemManual`) e os tipos `Conversa`,
  `Mensagem`, `ConversaStatus` (agora só `"ativo"` | `"pausado"`) —
  substitui `mock-data/conversas.ts` e `mock-data/conversas-destaque.ts`
  (ambos removidos).
- `conversas-view.tsx`: busca a lista via API real com polling a cada
  15s; ao abrir uma conversa, busca o detalhe com polling a cada 5s
  enquanto estiver aberta.
- `conversa-detail.tsx`: calcula se a janela de 24h expirou e, nesse
  caso, desabilita o campo de texto com uma mensagem explicativa no
  lugar do placeholder atual.
- `conversas-destaque-card.tsx`: passa a buscar os dados reais via
  `lib/api/conversas.ts` em vez do mock dedicado.
- `status-badge.tsx`: atualizado para os 2 status reais
  (`"ativo"` → "Ativo", `"pausado"` → "Pausado").

## Verificação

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
