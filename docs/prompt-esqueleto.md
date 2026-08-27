# Esqueleto de Prompt do Agente

Rascunho de referência para o prompt de sistema do agente de atendimento.
Ainda não conectado ao código — a lógica do agente está fora do escopo do
scaffold inicial.

## Estrutura sugerida

1. **Identidade**: nome da clínica, tipo (odontológica/estética/outro),
   tom de voz.
2. **Conhecimento**: conteúdo vindo de `base_conhecimento` para a
   `clinica_id` da conversa (horários, serviços, preços, políticas).
3. **Objetivo**: qualificar o lead, tirar dúvidas, e agendar um horário
   quando fizer sentido.
4. **Limites**: o que o agente não deve fazer (ex: dar diagnóstico
   médico/odontológico, prometer preços não confirmados).
5. **Ferramentas disponíveis**: consultar `base_conhecimento`, criar/checar
   `agendamentos`, atualizar `status` do `lead`.
