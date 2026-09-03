# Fundação WhatsApp

## Contexto

Primeiro sub-projeto da iniciativa "Agente de IA no WhatsApp", a peça
central do produto que ainda não existe: hoje `POST /webhook` só loga
a mensagem recebida (`console.log`) e responde `200`, sem salvar nada,
sem responder o paciente, sem saber a qual clínica a mensagem
pertence. Todo o trabalho anterior (Agenda, Profissionais,
Configurações) construiu o painel administrativo; este ciclo constrói
a base de comunicação real com o WhatsApp, sem ainda incluir a IA
(isso fica para o sub-projeto seguinte, "Cérebro do agente"). Um
terceiro sub-projeto ("Leads/Conversas no painel") cobre a tela de
conversas e a fila de atendimento humano.

O usuário já tem uma conta no Meta Business, mas relatou dificuldade
com a API do WhatsApp — a implementação deste ciclo inclui, na hora
certa, um guia passo a passo para configurar o App na Meta (App
Secret, número de teste, URL do webhook), já que isso exige uma URL
pública (não dá pra testar `localhost` direto).

## Escopo

- Cada clínica ganha credenciais próprias do WhatsApp Business
  (`whatsappPhoneNumberId`, `whatsappAccessToken`), configuráveis numa
  nova seção da tela de Configurações.
- O token de acesso é write-only: nunca volta em texto puro num `GET`
  (mesmo tratamento que `passwordHash` já recebe hoje) — a tela mostra
  só um indicador de "configurado"/"não configurado".
- Envio real de mensagem de texto via WhatsApp Cloud API, usando as
  credenciais da clínica.
- Recebimento real: `POST /webhook` passa a validar a assinatura da
  Meta, identificar a clínica dona do número que recebeu a mensagem,
  achar/criar o lead pelo telefone, e salvar a mensagem em
  `conversas`.
- Um botão "Enviar mensagem de teste" em Configurações, pra confirmar
  que a conexão funciona (e servir de ferramenta real pra quem está
  configurando pela primeira vez).

Fora de escopo: qualquer lógica de resposta automática/decisão (fica
para o sub-projeto "Cérebro do agente"); tela de Conversas e fila de
atendimento humano no painel (fica para o sub-projeto "Leads/Conversas
no painel"); múltiplos números de WhatsApp por clínica; qualquer tipo
de mensagem além de texto (áudio, imagem, sticker, etc. são
recebidos e ignorados, não geram erro).

## Modelo de dados

Só colunas novas, sem tabela nova:

```sql
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id TEXT;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_access_token TEXT;

ALTER TABLE conversas ADD COLUMN IF NOT EXISTS whatsapp_message_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversas_whatsapp_message_id
    ON conversas(whatsapp_message_id) WHERE whatsapp_message_id IS NOT NULL;
```

- `whatsappPhoneNumberId`/`whatsappAccessToken` em `clinicas`,
  nullable (a clínica pode não ter conectado ainda).
  `whatsappAccessToken` nunca é retornado por `GET /painel/clinica` —
  mesmo tratamento de `passwordHash`.
- `conversas.whatsappMessageId` guarda o `id` (`wamid`) que a Meta
  envia em cada mensagem. A Meta pode reentregar o mesmo webhook mais
  de uma vez; o índice único garante que uma segunda entrega do mesmo
  `wamid` simplesmente não insere de novo (tratado como sucesso, sem
  duplicar).

## Regras de negócio e segurança

- **Verificação de assinatura**: toda requisição em `POST /webhook` é
  validada contra o header `X-Hub-Signature-256` da Meta, usando
  HMAC-SHA256 com um novo `WHATSAPP_APP_SECRET` (segredo do App na
  Meta — um valor só, a nível de aplicação, não por clínica, assim
  como `JWT_SECRET`). Requisição sem assinatura válida recebe `401` e
  não é processada.
- **Roteamento**: extrai `phone_number_id` do payload
  (`entry[0].changes[0].value.metadata.phone_number_id`) e busca a
  clínica dona desse número com uma query direta, fora de
  `withClinicaContext` — nesse ponto ainda não se sabe qual é a
  clínica, então não há como abrir contexto de RLS (mesmo padrão já
  usado no login de `auth.ts`, que busca a clínica pelo e-mail antes
  de autenticar). Se nenhuma clínica tiver esse número configurado,
  responde `200` mesmo assim (para a Meta não ficar reentregando) e
  não salva nada.
- **Criação de lead**: se o telefone que escreveu ainda não existe
  como lead daquela clínica, cria um novo lead com
  `origem: "whatsapp"`.
- **Só texto por enquanto**: mensagens que não são do tipo `text` são
  ignoradas nesta versão — nada é salvo, sem erro, resposta `200`.
- **Envio de mensagem**: uma função `enviarMensagemWhatsapp(clinicaId,
  telefone, texto)` busca as credenciais da clínica (dentro de
  `withClinicaContext`, já que aqui a clínica é conhecida), chama a
  Cloud API da Meta, e salva a mensagem enviada em `conversas` com
  `papel: "assistant"` (mesma convenção já usada em `seed.ts`).
- **Confirmar que a conexão funciona**: a nova seção de Configurações
  ganha um botão "Enviar mensagem de teste" — a clínica informa um
  número de celular e o backend usa `enviarMensagemWhatsapp` para
  mandar uma mensagem fixa de confirmação. Serve tanto de verificação
  técnica quanto de utilidade real para quem está configurando pela
  primeira vez.

## Arquitetura

**Backend:**
- `server/src/db/schema.ts` / nova migration
  `0007_whatsapp_fundacao.sql` — as colunas do Modelo de dados.
- Novo `server/src/lib/whatsapp.ts`:
  - `verificarAssinaturaWebhook(corpoRaw: Buffer, assinatura: string):
    boolean` — HMAC-SHA256 com `WHATSAPP_APP_SECRET`.
  - `enviarMensagemWhatsapp(clinicaId: string, telefone: string,
    texto: string): Promise<void>` — busca credenciais, chama a Cloud
    API, salva em `conversas` (`papel: "assistant"`).
- `server/src/routes/webhook.ts` reescrito:
  - `GET /` inalterado (handshake já funciona).
  - `POST /`: valida assinatura (usa `req.rawBody`, que `index.ts`
    **já captura** desde um ciclo anterior — nenhuma mudança
    necessária ali) → extrai `phone_number_id` → busca clínica via
    `db` direto (fora de RLS, mesmo padrão do login) → se não achar,
    `200` e ignora → se achar e a mensagem for do tipo `text`,
    `withClinicaContext`: acha/cria o lead pelo telefone, insere em
    `conversas` (`papel: "user"`, com `whatsappMessageId`) → sempre
    responde `200`.
- `server/src/routes/clinica.ts`:
  - `GET /` passa a incluir `whatsappPhoneNumberId` e
    `whatsappConfigurado: boolean` (calculado, nunca o token em si).
  - `PATCH /` aceita `whatsappPhoneNumberId`/`whatsappAccessToken`
    opcionais (mesmo padrão dos outros campos — informar atualiza,
    omitir mantém).
  - Nova rota `POST /whatsapp-teste` — recebe `{ telefone }`, chama
    `enviarMensagemWhatsapp` com a mensagem fixa de confirmação,
    retorna `200`/erro específico se a Meta rejeitar (token inválido,
    número não verificado, etc. — propaga a mensagem de erro da Meta
    para o frontend).

**Painel:**
- `lib/api/configuracoes.ts`: `ConfiguracoesClinica` ganha
  `whatsappPhoneNumberId: string | null`, `whatsappConfigurado:
  boolean`; `AtualizarConfiguracoesPayload` ganha os dois campos
  opcionais; nova função `testarConexaoWhatsapp(telefone: string)`.
- `ConfiguracoesView`: novo card "Conexão com WhatsApp" — campo
  `phone_number_id`, campo de token (tipo senha, mostra "••••
  configurado" via placeholder quando `whatsappConfigurado`, vazio =
  não mexe), e um mini-formulário separado "Enviar mensagem de teste"
  (telefone + botão), com seu próprio estado de carregando/erro (não
  faz parte do "Salvar alterações" geral, já que dispara uma ação, não
  só edita estado).

## Verificação

Sem testes automatizados. `pnpm typecheck`/`pnpm build`, mais
verificação real em duas camadas:

- **Sem depender da Meta ainda**: construir uma assinatura HMAC válida
  e simular um payload de mensagem (no formato que a Meta usa) contra
  `POST /webhook` local — confirmar que salva em `conversas`/cria o
  lead corretamente; reenviar o mesmo payload (mesmo `wamid`) e
  confirmar que não duplica; mandar um `phone_number_id` desconhecido
  e confirmar que é ignorado (`200`, nada salvo); mandar sem
  assinatura válida e confirmar `401`.
- **Com credenciais reais da Meta**: configurar `phone_number_id`/
  token na tela de Configurações, usar "Enviar mensagem de teste" e
  confirmar que a mensagem chega no WhatsApp de verdade.
- **Ponta a ponta completo** (alguém manda mensagem pelo WhatsApp →
  cai no webhook local) exige uma URL pública apontando para o backend
  local (ex.: um túnel como ngrok), porque a Meta não consegue chamar
  `localhost`. Essa etapa é guiada passo a passo durante a
  implementação (App Secret, número de teste, URL do webhook,
  verificação de assinatura na Meta).
