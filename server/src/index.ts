import "dotenv/config";
import express from "express";
import { errorHandler } from "./middleware/error-handler.js";
import { painelRouter } from "./routes/painel.js";

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/painel", painelRouter);

app.use(errorHandler);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`servidor rodando na porta ${port}`);
});
