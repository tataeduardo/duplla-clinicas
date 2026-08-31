# Fundação de Autenticação Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar login real (e-mail + senha) entre o painel (Next.js) e o backend (Express), com sessão via JWT em cookie `httpOnly`, proxy via Next.js rewrites, logout, e guarda de rota no painel — substituindo o atalho de teste `x-clinica-id` por autenticação de verdade.

**Architecture:** Migration adiciona `email`/`password_hash` a `clinicas`; um script de seed cria uma clínica de desenvolvimento com senha hasheada. O backend ganha `POST /auth/login`/`POST /auth/logout` e uma middleware `requireAuth` (substitui `resolveTenant`) que lê/verifica o JWT do cookie. O painel proxya `/api/*` para o backend via `next.config.ts` (sem CORS), com `LoginForm` fazendo login de verdade e um `middleware.ts` redirecionando para `/login` quem não tiver o cookie de sessão.

**Tech Stack:** Backend: Express, `bcryptjs` (hash de senha), `jsonwebtoken` (JWT), `cookie-parser` (leitura de cookies). Painel: Next.js middleware + rewrites, `sonner` (toast de erro, já existente).

**Spec:** `docs/superpowers/specs/2026-08-31-auth-fundacao-design.md`

## Global Constraints

- Sem CORS — o painel só fala com sua própria origem Next.js; o proxy (`rewrites`) encaminha para o backend internamente.
- Cookie de sessão: nome `duplla_session`, `httpOnly`, `sameSite=lax`, `secure` só em produção (`NODE_ENV === "production"`), expira em 7 dias.
- O nome do cookie (`duplla_session`) é um literal repetido entre `server/` e `painel/` (projetos TypeScript separados, sem pacote compartilhado) — manter os dois em sincronia manualmente é intencional nesta etapa.
- `requireAuth` substitui `resolveTenant`/`tenant.ts` por completo — nenhuma rota deve continuar aceitando o header `x-clinica-id` como mecanismo de autenticação.
- Sem cadastro de clínica nova, sem recuperação de senha — só login/logout contra a clínica seedada.
- Sem testes automatizados — verificação via `pnpm build`/`tsc --noEmit` (Docker indisponível nesta máquina, verificação com Postgres real fica documentada para o usuário rodar depois).

---

### Task 1: Migration, schema Drizzle e configuração de ambiente

**Files:**
- Create: `db/migrations/0002_auth.sql`
- Modify: `server/src/db/schema.ts`
- Modify: `server/.env.example`
- Modify: `server/package.json`

**Interfaces:**
- Produces: colunas `email`/`password_hash` na tabela `clinicas` (schema real e Drizzle); dependências `bcryptjs`, `jsonwebtoken`, `cookie-parser` disponíveis para as próximas tarefas; `JWT_SECRET` documentada no `.env.example`; `PORT` do backend fixado em `3333` (evita colisão com a porta padrão 3000 do Next.js).

- [ ] **Step 1: Criar `db/migrations/0002_auth.sql`**

```sql
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS email TEXT UNIQUE;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS password_hash TEXT;
```

- [ ] **Step 2: Editar `server/src/db/schema.ts` — adicionar `email`/`passwordHash` a `clinicas`**

Localize a definição de `clinicas` e adicione as duas colunas novas logo depois de `telefoneWhatsapp`:

```ts
export const clinicas = pgTable("clinicas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  tipo: text("tipo"),
  telefoneWhatsapp: text("telefone_whatsapp").unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  promptCustomizado: text("prompt_customizado"),
  horarioFuncionamento: jsonb("horario_funcionamento"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

(mantenha o resto do arquivo — `baseConhecimento`, `leads`, `conversas`, `agendamentos` — exatamente como está)

- [ ] **Step 3: Editar `server/.env.example`**

Substitua o conteúdo por completo:

```
DATABASE_URL=postgres://duplla:change_me@localhost:5432/duplla_clinicas
ANTHROPIC_API_KEY=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
JWT_SECRET=troque_por_um_valor_aleatorio_longo
PORT=3333
```

- [ ] **Step 4: Editar `server/package.json` — adicionar dependências e o script `seed`**

Adicione ao objeto `dependencies`: `"bcryptjs": "^2.4.3"`, `"cookie-parser": "^1.4.7"`, `"jsonwebtoken": "^9.0.2"`.

Adicione ao objeto `devDependencies`: `"@types/bcryptjs": "^2.4.6"`, `"@types/cookie-parser": "^1.4.8"`, `"@types/jsonwebtoken": "^9.0.7"`.

Adicione ao objeto `scripts`, junto dos existentes: `"seed": "tsx src/db/seed.ts"`.

- [ ] **Step 5: Instalar as dependências**

```bash
cd server && pnpm install
```

Esperado: instala sem erros, `pnpm-lock.yaml` atualizado.

- [ ] **Step 6: Verificar o typecheck**

```bash
pnpm typecheck
```

Esperado: passa sem erros (nenhum destes arquivos ainda usa as libs novas em código — isso vem nas próximas tarefas — mas o schema e o `.env` já devem compilar).

- [ ] **Step 7: Commit**

```bash
cd .. && git add db/migrations/0002_auth.sql server/src/db/schema.ts server/.env.example server/package.json server/pnpm-lock.yaml
git commit -m "feat: add auth columns to clinicas schema and auth dependencies"
```

---

### Task 2: Script de seed da clínica de desenvolvimento

**Files:**
- Create: `server/src/db/seed.ts`

**Interfaces:**
- Consumes: `db`/`pool` de `../db/client.js` (já existente); `clinicas` de `./schema.js` (Task 1).
- Produces: script executável via `pnpm seed`, que cria/atualiza a clínica de desenvolvimento (`dona@clinicasorriso.com.br` / `duplla123`) com senha hasheada.

- [ ] **Step 1: Criar `server/src/db/seed.ts`**

```ts
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "./client.js";
import { clinicas } from "./schema.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

async function main() {
  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    await db.insert(clinicas).values({
      nome: "Clínica Sorriso",
      tipo: "odontologica",
      email: EMAIL_DEV,
      passwordHash,
    });
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Verificar o typecheck**

```bash
cd server && pnpm typecheck
```

Esperado: passa sem erros.

- [ ] **Step 3: Tentar rodar o seed (sem banco disponível, é esperado falhar na conexão)**

```bash
pnpm seed
```

Esperado: como não há Postgres rodando nesta máquina (Docker indisponível), o script deve falhar tentando conectar ao banco (erro de conexão, ex. `ECONNREFUSED`) — isso confirma que o script chegou até a tentativa de query, sem erro de sintaxe/tipo antes disso. Se o erro for de outra natureza (ex. erro de import, erro de sintaxe), reporte BLOCKED com o erro exato.

- [ ] **Step 4: Commit**

```bash
cd .. && git add server/src/db/seed.ts
git commit -m "feat: add dev clinic seed script"
```

---

### Task 3: Rotas de login/logout

**Files:**
- Create: `server/src/lib/session.ts`
- Create: `server/src/routes/auth.ts`

**Interfaces:**
- Consumes: `db` de `../db/client.js`; `clinicas` de `../db/schema.js`.
- Produces: `SESSION_COOKIE_NAME`/`getJwtSecret()` exportados de `../lib/session.js` (consumidos também pela Task 4); `authRouter` (Express `Router` com `POST /login` e `POST /logout`) exportado de `./auth.js` — montado na Task 4.

- [ ] **Step 1: Criar `server/src/lib/session.ts`**

```ts
export const SESSION_COOKIE_NAME = "duplla_session";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET não configurada");
  }
  return secret;
}
```

- [ ] **Step 2: Criar `server/src/routes/auth.ts`**

```ts
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { SESSION_COOKIE_NAME, getJwtSecret } from "../lib/session.js";

export const authRouter = Router();

const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, senha } = req.body as { email?: string; senha?: string };

    if (!email || !senha) {
      res.status(400).json({ error: "E-mail e senha são obrigatórios" });
      return;
    }

    const [clinica] = await db
      .select({ id: clinicas.id, passwordHash: clinicas.passwordHash })
      .from(clinicas)
      .where(eq(clinicas.email, email));

    if (!clinica || !clinica.passwordHash) {
      res.status(401).json({ error: "E-mail ou senha inválidos" });
      return;
    }

    const senhaValida = await bcrypt.compare(senha, clinica.passwordHash);
    if (!senhaValida) {
      res.status(401).json({ error: "E-mail ou senha inválidos" });
      return;
    }

    const token = jwt.sign({ clinicaId: clinica.id }, getJwtSecret(), { expiresIn: "7d" });

    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: COOKIE_MAX_AGE_MS,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ ok: true });
});
```

- [ ] **Step 3: Verificar o typecheck**

```bash
cd server && pnpm typecheck
```

Esperado: passa sem erros.

- [ ] **Step 4: Commit**

```bash
cd .. && git add server/src/lib/session.ts server/src/routes/auth.ts
git commit -m "feat: add login and logout routes with jwt session cookie"
```

---

### Task 4: Middleware `requireAuth`, atualização de `/painel/me` e wiring no `index.ts`

**Files:**
- Delete: `server/src/middleware/tenant.ts`
- Create: `server/src/middleware/require-auth.ts`
- Modify: `server/src/routes/painel.ts` (substitui por completo)
- Modify: `server/src/index.ts` (substitui por completo)

**Interfaces:**
- Consumes: `SESSION_COOKIE_NAME`/`getJwtSecret()` de `../lib/session.js` (Task 3); `db`/`clinicas` já existentes.
- Produces: `requireAuth` (middleware Express) exportado de `./require-auth.js`, incluindo a extensão global de tipo `Request.clinicaId`/`Request.rawBody` (movida de `tenant.ts`, que é removido) — usada por `painel.ts` e por qualquer rota futura que precise de autenticação.

- [ ] **Step 1: Apagar `server/src/middleware/tenant.ts`**

```bash
rm server/src/middleware/tenant.ts
```

- [ ] **Step 2: Criar `server/src/middleware/require-auth.ts`**

```ts
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { SESSION_COOKIE_NAME, getJwtSecret } from "../lib/session.js";

declare global {
  namespace Express {
    interface Request {
      clinicaId?: string;
      rawBody?: Buffer;
    }
  }
}

interface SessionPayload {
  clinicaId: string;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token) {
    res.status(401).json({ error: "Não autenticado" });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as SessionPayload;
    req.clinicaId = payload.clinicaId;
    next();
  } catch {
    res.status(401).json({ error: "Sessão inválida ou expirada" });
  }
}
```

- [ ] **Step 3: Substituir `server/src/routes/painel.ts` por completo**

```ts
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { clinicas } from "../db/schema.js";
import { requireAuth } from "../middleware/require-auth.js";

export const painelRouter = Router();

painelRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    const [clinica] = await db
      .select({ id: clinicas.id, nome: clinicas.nome, email: clinicas.email })
      .from(clinicas)
      .where(eq(clinicas.id, req.clinicaId));

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json(clinica);
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 4: Substituir `server/src/index.ts` por completo**

```ts
import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { authRouter } from "./routes/auth.js";
import { painelRouter } from "./routes/painel.js";
import { webhookRouter } from "./routes/webhook.js";

const app = express();
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/painel", painelRouter);
app.use("/webhook", webhookRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
```

- [ ] **Step 5: Verificar o typecheck**

```bash
cd server && pnpm typecheck
```

Esperado: passa sem erros — confirma que nenhum outro arquivo ainda importava `tenant.ts`/`resolveTenant` (se algo importar, o typecheck vai acusar um módulo não encontrado).

- [ ] **Step 6: Commit**

```bash
cd .. && git add server/src/middleware/require-auth.ts server/src/routes/painel.ts server/src/index.ts
git rm server/src/middleware/tenant.ts
git commit -m "feat: replace header-based tenant resolution with jwt requireAuth middleware"
```

---

### Task 5: Proxy do painel e login real

**Files:**
- Modify: `painel/next.config.ts` (substitui por completo)
- Modify: `painel/src/components/login/login-form.tsx` (substitui por completo)

**Interfaces:**
- Consumes: `toast` de `sonner` (já existente).
- Produces: rotas `/api/*` do painel proxiadas para o backend; `LoginForm` fazendo `POST /api/auth/login` de verdade.

- [ ] **Step 1: Substituir `painel/next.config.ts` por completo**

```ts
import type { NextConfig } from "next";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3333";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${SERVER_URL}/:path*`,
      },
    ];
  },
};

export default nextConfig;
```

- [ ] **Step 2: Substituir `painel/src/components/login/login-form.tsx` por completo**

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEnviando(true);

    try {
      const resposta = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });

      if (!resposta.ok) {
        toast.error("E-mail ou senha inválidos");
        return;
      }

      router.push("/dashboard");
    } catch {
      toast.error("Não foi possível conectar ao servidor");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-background/70 p-8 shadow-2xl backdrop-blur-md dark:border-white/20">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <div className="rounded bg-brand-magenta px-3 py-1.5">
          <span className="font-marker text-3xl leading-none text-brand-magenta-foreground">
            duplla
          </span>
        </div>
        <p className="text-sm text-muted-foreground">Painel da sua clínica</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input
            id="email"
            type="email"
            placeholder="voce@clinica.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input
            id="password"
            type="password"
            placeholder="••••••••"
            value={senha}
            onChange={(event) => setSenha(event.target.value)}
            required
          />
        </div>
        <Button
          type="submit"
          disabled={enviando}
          className="w-full bg-brand-magenta text-brand-magenta-foreground shadow-[0_0_24px_-4px] shadow-brand-magenta/60 transition-shadow hover:shadow-brand-magenta/80"
        >
          {enviando ? "Entrando..." : "Entrar"}
        </Button>
      </form>
    </div>
  );
}
```

- [ ] **Step 3: Verificar o build**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Commit**

```bash
cd .. && git add painel/next.config.ts painel/src/components/login/login-form.tsx
git commit -m "feat: proxy painel api routes to backend and wire real login submit"
```

---

### Task 6: Guarda de rota e logout no painel

**Files:**
- Create: `painel/src/middleware.ts`
- Modify: `painel/src/components/layout/topbar.tsx` (substitui por completo)

**Interfaces:**
- Consumes: `MobileNav`/`ThemeToggle` já existentes; `Button` já existente.
- Produces: redirecionamento para `/login` de qualquer rota do painel sem o cookie `duplla_session`; `Topbar` buscando a clínica logada via `GET /api/painel/me` e com botão de logout.

- [ ] **Step 1: Criar `painel/src/middleware.ts`**

```ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "duplla_session";

export function middleware(request: NextRequest) {
  const temSessao = request.cookies.has(SESSION_COOKIE_NAME);

  if (!temSessao) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/conversas/:path*",
    "/templates/:path*",
    "/agenda/:path*",
    "/base-conhecimento/:path*",
    "/configuracoes/:path*",
  ],
};
```

- [ ] **Step 2: Substituir `painel/src/components/layout/topbar.tsx` por completo**

```tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

interface ClinicaAtual {
  nome: string;
}

export function Topbar() {
  const router = useRouter();
  const [clinica, setClinica] = useState<ClinicaAtual | null>(null);

  useEffect(() => {
    fetch("/api/painel/me")
      .then((resposta) => (resposta.ok ? resposta.json() : null))
      .then(setClinica)
      .catch(() => setClinica(null));
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <header className="flex h-16 items-center justify-between border-b bg-background px-4 md:px-6">
      <MobileNav />
      <div className="hidden md:block" />
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <div className="flex items-center gap-2 rounded-full border px-3 py-1.5">
          <div className="h-6 w-6 rounded-full bg-brand-magenta/20" />
          <span className="text-sm font-medium">{clinica?.nome ?? "Carregando..."}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Sair">
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Verificar o build**

```bash
cd painel && pnpm build
```

Esperado: build conclui sem erros.

- [ ] **Step 4: Verificar que a guarda de rota redireciona sem sessão**

```bash
pnpm dev &
sleep 3
curl -s -o /dev/null -w "sem cookie: %{http_code}\n" http://localhost:3000/dashboard
kill %1
```

Esperado: `sem cookie: 307` (ou `200` seguido de redirect — confirme no header `location: /login` se o status não for um redirect direto; ajuste a porta se `3000` estiver ocupada). Isso confirma a guarda funcionando mesmo sem o backend estar no ar (a checagem é só a presença do cookie).

- [ ] **Step 5: Commit**

```bash
cd .. && git add painel/src/middleware.ts painel/src/components/layout/topbar.tsx
git commit -m "feat: add route guard middleware and real logout to topbar"
```

---

### Task 7: Verificação final e documentação

**Files:**
- Modify: `server/README.md` (se não existir, criar)
- Modify: `painel/README.md`

**Interfaces:** Nenhuma — tarefa de documentação e verificação, sem novo código de produto.

- [ ] **Step 1: Rodar o build/typecheck final dos dois projetos**

```bash
cd server && pnpm typecheck
cd ../painel && pnpm build
```

Esperado: ambos concluem sem erros.

- [ ] **Step 2: Verificar se `server/README.md` existe**

Se não existir, crie com o conteúdo abaixo. Se já existir, adicione uma seção "## Autenticação" com o mesmo conteúdo, sem remover o que já está lá.

```markdown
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

### Variáveis de ambiente

Além das já documentadas em `.env.example`, defina `JWT_SECRET` com um
valor aleatório longo antes de rodar em qualquer ambiente real.
```

- [ ] **Step 3: Editar `painel/README.md`**

Adicione uma seção "## Autenticação" (ou atualize se já houver uma
seção de Status relacionada), documentando: que o painel agora exige
login real contra o backend (`/api/auth/login`, proxiado via
`next.config.ts`); as credenciais da clínica de desenvolvimento
(mesmas do `server/README.md`, `dona@clinicasorriso.com.br` /
`duplla123`, criadas via `pnpm seed` no backend); que rotas do painel
redirecionam para `/login` sem sessão (`painel/src/middleware.ts`).

Adicione ao final do "Checklist de verificação manual" existente:

```markdown
- [ ] Com o backend rodando (`docker compose up`, `pnpm migrate`,
      `pnpm seed`, `pnpm dev` no `server/`) e o painel rodando
      (`pnpm dev`), fazer login com a clínica de desenvolvimento e
      confirmar que chega ao `/dashboard`; conferir que o nome da
      clínica aparece na topbar; clicar em sair e confirmar que volta
      para `/login`; tentar acessar `/dashboard` diretamente sem estar
      logado e confirmar o redirect para `/login`.
```

- [ ] **Step 4: Commit**

```bash
git add server/README.md painel/README.md
git commit -m "docs: document auth setup, dev clinic credentials and manual verification checklist"
```
