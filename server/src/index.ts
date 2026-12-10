process.env.TZ = "America/Sao_Paulo";

import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middleware/error-handler.js";
import { agendamentosRouter } from "./routes/agendamentos.js";
import { authRouter } from "./routes/auth.js";
import { baseConhecimentoRouter } from "./routes/base-conhecimento.js";
import { clinicaRouter } from "./routes/clinica.js";
import { conversasRouter } from "./routes/conversas.js";
import { leadsRouter } from "./routes/leads.js";
import { painelRouter } from "./routes/painel.js";
import { profissionaisRouter } from "./routes/profissionais.js";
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
app.use("/painel/leads", leadsRouter);
app.use("/painel/agendamentos", agendamentosRouter);
app.use("/painel/base-conhecimento", baseConhecimentoRouter);
app.use("/painel/clinica", clinicaRouter);
app.use("/painel/conversas", conversasRouter);
app.use("/painel/profissionais", profissionaisRouter);
app.use("/webhook", webhookRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3333);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
