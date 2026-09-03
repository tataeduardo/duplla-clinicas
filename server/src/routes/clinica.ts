import { Router } from "express";
import { eq } from "drizzle-orm";
import { clinicas } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";
import { enviarMensagemWhatsapp, WhatsappEnvioError } from "../lib/whatsapp.js";

export const clinicaRouter = Router();

const TIPOS_VALIDOS = ["odontologica", "estetica", "outro"] as const;
type TipoClinica = (typeof TIPOS_VALIDOS)[number];

const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

interface BlocoHorario {
  dia: string;
  ativo: boolean;
  abertura: string;
  fechamento: string;
}

function isTipoValido(valor: unknown): valor is TipoClinica {
  return typeof valor === "string" && (TIPOS_VALIDOS as readonly string[]).includes(valor);
}

function validarHorarioFuncionamento(valor: unknown): BlocoHorario[] | null {
  if (!Array.isArray(valor)) return null;

  const blocos: BlocoHorario[] = [];

  for (const item of valor) {
    if (typeof item !== "object" || item === null) return null;
    const { dia, ativo, abertura, fechamento } = item as Record<string, unknown>;

    if (typeof dia !== "string" || !dia.trim()) return null;
    if (typeof ativo !== "boolean") return null;
    if (typeof abertura !== "string" || !REGEX_HORA.test(abertura)) return null;
    if (typeof fechamento !== "string" || !REGEX_HORA.test(fechamento)) return null;

    blocos.push({ dia, ativo, abertura, fechamento });
  }

  return blocos;
}

function validarServicosPrestados(valor: unknown): string[] | null {
  if (!Array.isArray(valor)) return null;

  const servicos: string[] = [];
  for (const item of valor) {
    if (typeof item !== "string" || !item.trim()) return null;
    servicos.push(item.trim());
  }

  return servicos;
}

clinicaRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const clinica = await withClinicaContext(clinicaId, async (tx) => {
      const [linha] = await tx
        .select({
          nome: clinicas.nome,
          tipo: clinicas.tipo,
          telefoneWhatsapp: clinicas.telefoneWhatsapp,
          promptCustomizado: clinicas.promptCustomizado,
          horarioFuncionamento: clinicas.horarioFuncionamento,
          duracaoPadraoMinutos: clinicas.duracaoPadraoMinutos,
          antecedenciaMinimaHoras: clinicas.antecedenciaMinimaHoras,
          servicosPrestados: clinicas.servicosPrestados,
          whatsappPhoneNumberId: clinicas.whatsappPhoneNumberId,
          whatsappAccessToken: clinicas.whatsappAccessToken,
        })
        .from(clinicas)
        .where(eq(clinicas.id, clinicaId));

      return linha ?? null;
    });

    if (!clinica) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    const { whatsappAccessToken, ...clinicaSemToken } = clinica;

    res.json({
      ...clinicaSemToken,
      whatsappConfigurado: Boolean(clinica.whatsappPhoneNumberId) && Boolean(whatsappAccessToken),
    });
  } catch (err) {
    next(err);
  }
});

clinicaRouter.patch("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const {
      nome,
      tipo,
      promptCustomizado,
      horarioFuncionamento,
      duracaoPadraoMinutos,
      antecedenciaMinimaHoras,
      servicosPrestados,
      whatsappPhoneNumberId,
      whatsappAccessToken,
    } = req.body ?? {};

    const atualizacoes: Partial<{
      nome: string;
      tipo: TipoClinica;
      promptCustomizado: string | null;
      horarioFuncionamento: BlocoHorario[];
      duracaoPadraoMinutos: number;
      antecedenciaMinimaHoras: number;
      servicosPrestados: string[];
      whatsappPhoneNumberId: string | null;
      whatsappAccessToken: string | null;
    }> = {};

    if (nome !== undefined) {
      if (typeof nome !== "string" || !nome.trim()) {
        res.status(400).json({ error: "Campo 'nome' inválido" });
        return;
      }
      atualizacoes.nome = nome.trim();
    }

    if (tipo !== undefined) {
      if (!isTipoValido(tipo)) {
        res.status(400).json({ error: "Campo 'tipo' inválido" });
        return;
      }
      atualizacoes.tipo = tipo;
    }

    if (promptCustomizado !== undefined) {
      if (promptCustomizado !== null && typeof promptCustomizado !== "string") {
        res.status(400).json({ error: "Campo 'promptCustomizado' inválido" });
        return;
      }
      atualizacoes.promptCustomizado = promptCustomizado;
    }

    if (horarioFuncionamento !== undefined) {
      const blocos = validarHorarioFuncionamento(horarioFuncionamento);
      if (blocos === null) {
        res.status(400).json({ error: "Campo 'horarioFuncionamento' inválido" });
        return;
      }
      atualizacoes.horarioFuncionamento = blocos;
    }

    if (duracaoPadraoMinutos !== undefined) {
      if (
        typeof duracaoPadraoMinutos !== "number" ||
        !Number.isInteger(duracaoPadraoMinutos) ||
        duracaoPadraoMinutos <= 0
      ) {
        res.status(400).json({ error: "Campo 'duracaoPadraoMinutos' inválido" });
        return;
      }
      atualizacoes.duracaoPadraoMinutos = duracaoPadraoMinutos;
    }

    if (antecedenciaMinimaHoras !== undefined) {
      if (
        typeof antecedenciaMinimaHoras !== "number" ||
        !Number.isInteger(antecedenciaMinimaHoras) ||
        antecedenciaMinimaHoras < 0
      ) {
        res.status(400).json({ error: "Campo 'antecedenciaMinimaHoras' inválido" });
        return;
      }
      atualizacoes.antecedenciaMinimaHoras = antecedenciaMinimaHoras;
    }

    if (servicosPrestados !== undefined) {
      const servicos = validarServicosPrestados(servicosPrestados);
      if (servicos === null) {
        res.status(400).json({ error: "Campo 'servicosPrestados' inválido" });
        return;
      }
      atualizacoes.servicosPrestados = servicos;
    }

    if (whatsappPhoneNumberId !== undefined) {
      if (
        whatsappPhoneNumberId !== null &&
        (typeof whatsappPhoneNumberId !== "string" || !whatsappPhoneNumberId.trim())
      ) {
        res.status(400).json({ error: "Campo 'whatsappPhoneNumberId' inválido" });
        return;
      }
      atualizacoes.whatsappPhoneNumberId = whatsappPhoneNumberId;
    }

    if (whatsappAccessToken !== undefined) {
      if (
        whatsappAccessToken !== null &&
        (typeof whatsappAccessToken !== "string" || !whatsappAccessToken.trim())
      ) {
        res.status(400).json({ error: "Campo 'whatsappAccessToken' inválido" });
        return;
      }
      atualizacoes.whatsappAccessToken = whatsappAccessToken;
    }

    if (Object.keys(atualizacoes).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    let atualizado;
    try {
      atualizado = await withClinicaContext(clinicaId, async (tx) => {
        const [linha] = await tx
          .update(clinicas)
          .set(atualizacoes)
          .where(eq(clinicas.id, clinicaId))
          .returning({ id: clinicas.id });

        return linha ?? null;
      });
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        res.status(409).json({ error: "Este número de WhatsApp já está conectado a outra clínica" });
        return;
      }
      throw err;
    }

    if (!atualizado) {
      res.status(404).json({ error: "Clínica não encontrada" });
      return;
    }

    res.json({ id: atualizado.id });
  } catch (err) {
    next(err);
  }
});

clinicaRouter.post("/whatsapp-teste", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { telefone } = req.body ?? {};

    if (typeof telefone !== "string" || !telefone.trim()) {
      res.status(400).json({ error: "Campo 'telefone' é obrigatório" });
      return;
    }

    try {
      await enviarMensagemWhatsapp(
        clinicaId,
        telefone.trim(),
        "Conexão com o WhatsApp configurada com sucesso ✅",
      );
    } catch (err) {
      if (err instanceof WhatsappEnvioError) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
