import { Router } from "express";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { agendamentos, leads } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

agendamentosRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const mes = req.query.mes;
    if (typeof mes !== "string" || !REGEX_MES.test(mes)) {
      res.status(400).json({ error: "Parâmetro 'mes' inválido, use o formato YYYY-MM" });
      return;
    }

    const [anoStr, mesStr] = mes.split("-");
    const ano = Number(anoStr);
    const mesIndice = Number(mesStr) - 1;
    const primeiroDiaMes = new Date(ano, mesIndice, 1);
    const diaSemanaInicio = primeiroDiaMes.getDay();
    const inicioGrade = new Date(ano, mesIndice, 1 - diaSemanaInicio);
    const fimGrade = new Date(inicioGrade);
    fimGrade.setDate(inicioGrade.getDate() + 42);

    const linhas = await withClinicaContext(clinicaId, (tx) =>
      tx
        .select({
          id: agendamentos.id,
          leadId: agendamentos.leadId,
          leadNome: leads.nome,
          observacoes: agendamentos.observacoes,
          dataHora: agendamentos.dataHora,
          status: agendamentos.status,
        })
        .from(agendamentos)
        .innerJoin(leads, eq(agendamentos.leadId, leads.id))
        .where(
          and(
            eq(agendamentos.clinicaId, clinicaId),
            gte(agendamentos.dataHora, inicioGrade),
            lt(agendamentos.dataHora, fimGrade),
          ),
        )
        .orderBy(asc(agendamentos.dataHora)),
    );

    res.json(linhas);
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { leadId, leadNovo, dataHora, observacoes } = req.body ?? {};

    if (!dataHora || typeof dataHora !== "string") {
      res.status(400).json({ error: "Campo 'dataHora' é obrigatório" });
      return;
    }

    const dataHoraParsed = new Date(dataHora);
    if (Number.isNaN(dataHoraParsed.getTime())) {
      res.status(400).json({ error: "Campo 'dataHora' inválido" });
      return;
    }

    if (Boolean(leadId) === Boolean(leadNovo)) {
      res.status(400).json({ error: "Informe exatamente um de 'leadId' ou 'leadNovo'" });
      return;
    }

    type ResultadoPost =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPost> => {
      let leadIdFinal: string;

      if (leadId) {
        if (typeof leadId !== "string") {
          return { tipo: "erro", status: 400, corpo: { error: "Campo 'leadId' inválido" } };
        }

        const [leadExistente] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.id, leadId), eq(leads.clinicaId, clinicaId)));

        if (!leadExistente) {
          return { tipo: "erro", status: 404, corpo: { error: "Lead não encontrado" } };
        }

        leadIdFinal = leadExistente.id;
      } else {
        const nome = leadNovo?.nome;
        const telefone = leadNovo?.telefone;

        if (
          typeof nome !== "string" ||
          !nome.trim() ||
          typeof telefone !== "string" ||
          !telefone.trim()
        ) {
          return {
            tipo: "erro",
            status: 400,
            corpo: { error: "'leadNovo' precisa de 'nome' e 'telefone'" },
          };
        }

        const telefoneNormalizado = telefone.trim();

        const [leadExistentePorTelefone] = await tx
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.clinicaId, clinicaId), eq(leads.telefone, telefoneNormalizado)));

        if (leadExistentePorTelefone) {
          leadIdFinal = leadExistentePorTelefone.id;
        } else {
          const [leadCriado] = await tx
            .insert(leads)
            .values({
              clinicaId,
              nome: nome.trim(),
              telefone: telefoneNormalizado,
              origem: "manual",
            })
            .returning({ id: leads.id });

          leadIdFinal = leadCriado.id;
        }
      }

      const [agendamentoCriado] = await tx
        .insert(agendamentos)
        .values({
          clinicaId,
          leadId: leadIdFinal,
          dataHora: dataHoraParsed,
          observacoes: typeof observacoes === "string" ? observacoes : null,
          status: "confirmado",
        })
        .returning({ id: agendamentos.id });

      return { tipo: "sucesso", id: agendamentoCriado.id };
    });

    if (resultado.tipo === "erro") {
      res.status(resultado.status).json(resultado.corpo);
      return;
    }

    res.status(201).json({ id: resultado.id });
  } catch (err) {
    next(err);
  }
});

agendamentosRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { dataHora, observacoes, status } = req.body ?? {};

    const atualizacoes: Partial<{
      dataHora: Date;
      observacoes: string | null;
      status: StatusAgendamento;
    }> = {};

    if (dataHora !== undefined) {
      if (typeof dataHora !== "string") {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      const dataHoraParsed = new Date(dataHora);
      if (Number.isNaN(dataHoraParsed.getTime())) {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      atualizacoes.dataHora = dataHoraParsed;
    }

    if (observacoes !== undefined) {
      if (observacoes !== null && typeof observacoes !== "string") {
        res.status(400).json({ error: "Campo 'observacoes' inválido" });
        return;
      }
      atualizacoes.observacoes = observacoes;
    }

    if (status !== undefined) {
      if (!isStatusValido(status)) {
        res.status(400).json({ error: "Campo 'status' inválido" });
        return;
      }
      atualizacoes.status = status;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const agendamentoAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .update(agendamentos)
        .set(atualizacoes)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)))
        .returning({ id: agendamentos.id });

      return linha ?? null;
    });

    if (!agendamentoAtualizado) {
      res.status(404).json({ error: "Agendamento não encontrado" });
      return;
    }

    res.json({ id: agendamentoAtualizado.id });
  } catch (err) {
    next(err);
  }
});
