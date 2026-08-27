# Painel do Dono — Tela de Conversas

## Contexto

Segundo sub-projeto do frontend do Painel do Dono, depois da Fundação +
Login + Dashboard (ver `docs/superpowers/specs/2026-08-27-painel-fundacao-design.md`).
Implementa a tela de Conversas — hoje um placeholder "em breve" na
navegação. Dados mockados nesta etapa, sem conexão ao `/server`.

## Escopo

- Lista de conversas ativas com status.
- Ao selecionar uma conversa: histórico completo, pausar/retomar o
  agente, responder manualmente quando pausado.
- Indicador visual da janela de 24h do WhatsApp (tempo restante antes de
  precisar de template aprovado para reabrir a conversa).

Fora de escopo: envio real de mensagens, integração com o `/server` ou
WhatsApp, roteamento por `/conversas/[id]` (a seleção é local à página),
paginação/scroll infinito da lista.

## Arquitetura

`src/app/(painel)/conversas/page.tsx` (substitui o placeholder "em breve"
da Fundação) renderiza um layout de duas colunas dentro da própria
página — sem sub-rotas. Estado de qual conversa está selecionada vive em
`useState` no componente client da página. Dados mockados em
`src/lib/mock-data/conversas.ts`, com formas pensadas para se aproximar
das tabelas `leads` e `conversas` do backend (ver
`db/migrations/0001_init.sql`).

## Layout: lista + detalhe lado a lado

Duas colunas dentro da área de conteúdo do painel (que já tem sidebar e
topbar da Fundação): lista à esquerda (largura fixa, ex. `w-80`), detalhe
ocupando o restante. Em telas estreitas, a lista ocupa a tela toda até
uma conversa ser selecionada, e o detalhe assume a tela toda com um botão
de voltar — mesmo espírito responsivo do resto do painel, mas usando
`useState` local (não rota), já que não há `/conversas/[id]`.

## Lista de conversas (painel esquerdo)

Cada item mostra: nome/telefone do lead, trecho da última mensagem,
horário relativo, e um badge de status:

- **Respondendo** — verde, agente de IA ativo.
- **Pausado** — âmbar, aguardando resposta manual da clínica.
- **Aguardando** — cinza, lead ainda não respondeu.

A conversa selecionada fica destacada (`bg-brand-magenta/10`, mesmo
padrão da sidebar). Campo de busca no topo da lista, filtrando
client-side por nome/telefone sobre os dados mockados. Lista com scroll
próprio, independente do painel de detalhe.

## Detalhe da conversa (painel direito)

**Cabeçalho:** nome/telefone do lead, badge de status, indicador de
janela de 24h (contagem regressiva, ex. "23h 12min restantes", com
tooltip explicando o motivo), e o botão de ação principal — "Pausar
agente" (quando respondendo) ou "Retomar agente" (quando pausado). O
indicador de 24h muda de cor conforme o tempo restante: verde (mais de
6h), âmbar (entre 2h e 6h), vermelho (menos de 2h).

**Histórico de mensagens**, 3 estilos de balão:

- Mensagem do lead: alinhada à esquerda, fundo neutro.
- Resposta do agente de IA: alinhada à direita, fundo
  `bg-brand-magenta/10`, ícone de "sparkles" indicando origem IA.
- Resposta manual da clínica: alinhada à direita, fundo `bg-brand-magenta`
  sólido, sem ícone de IA.

Scroll interno, mensagens mais recentes embaixo.

**Caixa de resposta manual:** `Textarea` + botão "Enviar", habilitada
apenas quando o agente está pausado. Enviar adiciona a mensagem
(mockado, sem envio real) ao fim do histórico como uma mensagem da
clínica. Quando o agente está respondendo, a caixa aparece desabilitada
com uma dica ("Pause o agente para responder manualmente").

## Dados mockados

`src/lib/mock-data/conversas.ts` define uma lista de conversas (5-6),
cobrindo os 3 status, com históricos de tamanhos variados (incluindo pelo
menos uma com as 3 origens de mensagem representadas) e janelas de 24h em
estágios diferentes (uma perto de expirar, para mostrar o estado
vermelho).

## Verificação

Sem testes automatizados — mesmo padrão dos sub-projetos anteriores.
Verificação via `pnpm build` (typecheck) e checagem manual: selecionar
conversas diferentes, pausar/retomar o agente, enviar uma mensagem manual,
conferir a cor do indicador de 24h em diferentes conversas mockadas, e o
comportamento responsivo em mobile.
