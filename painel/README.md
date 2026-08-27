# Painel do Dono

Placeholder. O frontend do Painel do Dono (visualização de leads, conversas,
agendamentos e configuração da clínica) ainda não foi implementado.

Quando for iniciado, deve consumir as rotas expostas em `server/src/routes/painel.ts`,
autenticando-se e enviando o header `x-clinica-id` (ou um mecanismo de sessão
equivalente) esperado pelo middleware `resolveTenant`.
