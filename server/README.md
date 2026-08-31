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

### Variáveis de ambiente

Além das já documentadas em `.env.example`, defina `JWT_SECRET` com um
valor aleatório longo antes de rodar em qualquer ambiente real.
