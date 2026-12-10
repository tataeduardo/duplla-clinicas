import { Router } from "express";
import { and, asc, eq, gt, gte, lt, ne } from "drizzle-orm";
import { agendamentos, clinicas, leads, profissionais, profissionalDisponibilidade } from "../db/schema.js";
import type { Tx } from "../db/tenant-context.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const agendamentosRouter = Router();

const REGEX_MES = /^\d{4}-\d{2}$/;
const STATUS_VALIDOS = ["confirmado", "cancelado", "concluido"] as const;
type StatusAgendamento = (typeof STATUS_VALIDOS)[number];

function isStatusValido(valor: unknown): valor is StatusAgendamento {
  return typeof valor === "string" && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

async function buscarConfiguracoesAgenda(
  tx: Tx,
  clinicaId: string,
): Promise<{ duracaoPadraoMinutos: number; antecedenciaMinimaHoras: number } | null> {
  const [clinica] = await tx
    .select({
      duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
      antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
    })
    .from(clinicas)
    .where(eq(clinicas.id, clinicaId));

  return clinica ?? null;
}

export function validarAntecedenciaMinima(
  dataHora: Date,
  antecedenciaMinimaHoras: number,
): { valido: true } | { valido: false; mensagem: string } {
  if (antecedenciaMinimaHoras <= 0) return { valido: true };

  const limiteMinimo = new Date(Date.now() + antecedenciaMinimaHoras * 60 * 60 * 1000);
  if (dataHora < limiteMinimo) {
    return {
      valido: false,
      mensagem: `Agendamento precisa ser feito com pelo menos ${antecedenciaMinimaHoras} hora(s) de antecedência`,
    };
  }

  return { valido: true };
}

export const LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD = 3;

export async function contarAgendamentosFuturos(
  tx: Tx,
  clinicaId: string,
  leadId: string,
): Promise<number> {
  const linhas = await tx
    .select({ id: agendamentos.id })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        eq(agendamentos.leadId, leadId),
        ne(agendamentos.status, "cancelado"),
        gt(agendamentos.dataHora, new Date()),
      ),
    );

  return linhas.length;
}

export async function verificarConflito(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  duracaoMinutos: number,
  agendamentoIdExcluido?: string,
): Promise<boolean> {
  const janelaInicio = new Date(inicio.getTime() - duracaoMinutos * 60 * 1000);
  const janelaFim = new Date(inicio.getTime() + duracaoMinutos * 60 * 1000);

  const linhas = await tx
    .select({ id: agendamentos.id })
    .from(agendamentos)
    .where(
      and(
        eq(agendamentos.clinicaId, clinicaId),
        eq(agendamentos.profissionalId, profissionalId),
        ne(agendamentos.status, "cancelado"),
        gt(agendamentos.dataHora, janelaInicio),
        lt(agendamentos.dataHora, janelaFim),
      ),
    );

  return linhas.some((linha) => linha.id !== agendamentoIdExcluido);
}

export async function verificarDisponibilidade(
  tx: Tx,
  clinicaId: string,
  profissionalId: string,
  inicio: Date,
  duracaoMinutos: number,
): Promise<boolean> {
  const diaSemana = inicio.getDay();
  const pad = (valor: number) => String(valor).padStart(2, "0");
  const horaInicioStr = `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`;
  const fim = new Date(inicio.getTime() + duracaoMinutos * 60 * 1000);
  const horaFimStr = `${pad(fim.getHours())}:${pad(fim.getMinutes())}`;

  const blocos = await tx
    .select({
      horaInicio: profissionalDisponibilidade.horaInicio,
      horaFim: profissionalDisponibilidade.horaFim,
    })
    .from(profissionalDisponibilidade)
    .where(
      and(
        eq(profissionalDisponibilidade.clinicaId, clinicaId),
        eq(profissionalDisponibilidade.profissionalId, profissionalId),
        eq(profissionalDisponibilidade.diaSemana, diaSemana),
      ),
    );

  return blocos.some(
    (bloco) => bloco.horaInicio.slice(0, 5) <= horaInicioStr && bloco.horaFim.slice(0, 5) >= horaFimStr,
  );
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
          profissionalId: agendamentos.profissionalId,
          profissionalNome: profissionais.nome,
          especialidade: profissionais.especialidade,
          observacoes: agendamentos.observacoes,
          dataHora: agendamentos.dataHora,
          status: agendamentos.status,
        })
        .from(agendamentos)
        .innerJoin(leads, eq(agendamentos.leadId, leads.id))
        .leftJoin(profissionais, eq(agendamentos.profissionalId, profissionais.id))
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

    const { leadId, leadNovo, profissionalId, dataHora, observacoes } = req.body ?? {};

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

    if (typeof profissionalId !== "string" || !profissionalId.trim()) {
      res.status(400).json({ error: "Campo 'profissionalId' é obrigatório" });
      return;
    }

    type ResultadoPost =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPost> => {
      const configuracoes = await buscarConfiguracoesAgenda(tx, clinicaId);
      if (!configuracoes) {
        return { tipo: "erro", status: 404, corpo: { error: "Clínica não encontrada" } };
      }

      const antecedencia = validarAntecedenciaMinima(
        dataHoraParsed,
        configuracoes.antecedenciaMinimaHoras,
      );
      if (!antecedencia.valido) {
        return { tipo: "erro", status: 400, corpo: { error: antecedencia.mensagem } };
      }

      const [profissional] = await tx
        .select({ id: profissionais.id })
        .from(profissionais)
        .where(
          and(
            eq(profissionais.id, profissionalId),
            eq(profissionais.clinicaId, clinicaId),
            eq(profissionais.ativo, true),
          ),
        );

      if (!profissional) {
        return { tipo: "erro", status: 404, corpo: { error: "Profissional não encontrado" } };
      }

      const temConflito = await verificarConflito(
        tx,
        clinicaId,
        profissionalId,
        dataHoraParsed,
        configuracoes.duracaoPadraoMinutos,
      );
      if (temConflito) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "Profissional já tem agendamento nesse horário" },
        };
      }

      const disponivel = await verificarDisponibilidade(
        tx,
        clinicaId,
        profissionalId,
        dataHoraParsed,
        configuracoes.duracaoPadraoMinutos,
      );
      if (!disponivel) {
        return {
          tipo: "erro",
          status: 409,
          corpo: { error: "Fora do horário de atendimento do profissional" },
        };
      }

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

      const totalFuturos = await contarAgendamentosFuturos(tx, clinicaId, leadIdFinal);
      if (totalFuturos >= LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD) {
        return {
          tipo: "erro",
          status: 409,
          corpo: {
            error: `Lead já tem ${totalFuturos} agendamento(s) futuro(s) (limite: ${LIMITE_AGENDAMENTOS_FUTUROS_POR_LEAD})`,
          },
        };
      }

      const [agendamentoCriado] = await tx
        .insert(agendamentos)
        .values({
          clinicaId,
          leadId: leadIdFinal,
          profissionalId,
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
    const { dataHora, observacoes, status, profissionalId } = req.body ?? {};

    const atualizacoes: Partial<{
      dataHora: Date;
      observacoes: string | null;
      status: StatusAgendamento;
      profissionalId: string;
    }> = {};

    let dataHoraParsed: Date | undefined;
    if (dataHora !== undefined) {
      if (typeof dataHora !== "string") {
        res.status(400).json({ error: "Campo 'dataHora' inválido" });
        return;
      }
      dataHoraParsed = new Date(dataHora);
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

    if (profissionalId !== undefined) {
      if (typeof profissionalId !== "string" || !profissionalId.trim()) {
        res.status(400).json({ error: "Campo 'profissionalId' inválido" });
        return;
      }
      atualizacoes.profissionalId = profissionalId;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    type ResultadoPatch =
      | { tipo: "erro"; status: number; corpo: { error: string } }
      | { tipo: "sucesso"; id: string };

    const resultado = await withClinicaContext(clinicaId, async (tx): Promise<ResultadoPatch> => {
      const [existente] = await tx
        .select({
          id: agendamentos.id,
          dataHora: agendamentos.dataHora,
          profissionalId: agendamentos.profissionalId,
        })
        .from(agendamentos)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)));

      if (!existente) {
        return { tipo: "erro", status: 404, corpo: { error: "Agendamento não encontrado" } };
      }

      const precisaRevalidar = dataHoraParsed !== undefined || profissionalId !== undefined;

      if (precisaRevalidar) {
        const profissionalIdEfetivo = atualizacoes.profissionalId ?? existente.profissionalId;
        const dataHoraEfetiva = dataHoraParsed ?? existente.dataHora;

        if (!profissionalIdEfetivo) {
          return {
            tipo: "erro",
            status: 400,
            corpo: { error: "Informe 'profissionalId' para alterar a data deste agendamento" },
          };
        }

        const configuracoes = await buscarConfiguracoesAgenda(tx, clinicaId);
        if (!configuracoes) {
          return { tipo: "erro", status: 404, corpo: { error: "Clínica não encontrada" } };
        }

        if (dataHoraParsed !== undefined) {
          const antecedencia = validarAntecedenciaMinima(
            dataHoraParsed,
            configuracoes.antecedenciaMinimaHoras,
          );
          if (!antecedencia.valido) {
            return { tipo: "erro", status: 400, corpo: { error: antecedencia.mensagem } };
          }
        }

        const [profissional] = await tx
          .select({ id: profissionais.id })
          .from(profissionais)
          .where(
            and(
              eq(profissionais.id, profissionalIdEfetivo),
              eq(profissionais.clinicaId, clinicaId),
              eq(profissionais.ativo, true),
            ),
          );

        if (!profissional) {
          return { tipo: "erro", status: 404, corpo: { error: "Profissional não encontrado" } };
        }

        const temConflito = await verificarConflito(
          tx,
          clinicaId,
          profissionalIdEfetivo,
          dataHoraEfetiva,
          configuracoes.duracaoPadraoMinutos,
          id,
        );
        if (temConflito) {
          return {
            tipo: "erro",
            status: 409,
            corpo: { error: "Profissional já tem agendamento nesse horário" },
          };
        }

        const disponivel = await verificarDisponibilidade(
          tx,
          clinicaId,
          profissionalIdEfetivo,
          dataHoraEfetiva,
          configuracoes.duracaoPadraoMinutos,
        );
        if (!disponivel) {
          return {
            tipo: "erro",
            status: 409,
            corpo: { error: "Fora do horário de atendimento do profissional" },
          };
        }
      }

      await tx
        .update(agendamentos)
        .set(atualizacoes)
        .where(and(eq(agendamentos.id, id), eq(agendamentos.clinicaId, clinicaId)));

      return { tipo: "sucesso", id: existente.id };
    });

    if (resultado.tipo === "erro") {
      res.status(resultado.status).json(resultado.corpo);
      return;
    }

    res.json({ id: resultado.id });
  } catch (err) {
    next(err);
  }
});
