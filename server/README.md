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

### Variáveis de ambiente

Além das já documentadas em `.env.example`, defina `JWT_SECRET` com um
valor aleatório longo antes de rodar em qualquer ambiente real.
