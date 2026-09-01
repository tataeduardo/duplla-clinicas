import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { profissionais, profissionalDisponibilidade } from "../db/schema.js";
import { withClinicaContext } from "../db/tenant-context.js";
import { requireAuth } from "../middleware/require-auth.js";

export const profissionaisRouter = Router();

const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

interface BlocoDisponibilidade {
  diaSemana: number;
  horaInicio: string;
  horaFim: string;
}

function validarDisponibilidade(valor: unknown): BlocoDisponibilidade[] | null {
  if (!Array.isArray(valor)) return null;

  const blocos: BlocoDisponibilidade[] = [];

  for (const item of valor) {
    if (typeof item !== "object" || item === null) return null;
    const { diaSemana, horaInicio, horaFim } = item as Record<string, unknown>;

    if (
      typeof diaSemana !== "number" ||
      !Number.isInteger(diaSemana) ||
      diaSemana < 0 ||
      diaSemana > 6
    ) {
      return null;
    }
    if (typeof horaInicio !== "string" || !REGEX_HORA.test(horaInicio)) return null;
    if (typeof horaFim !== "string" || !REGEX_HORA.test(horaFim)) return null;
    if (horaFim <= horaInicio) return null;

    blocos.push({ diaSemana, horaInicio, horaFim });
  }

  return blocos;
}

profissionaisRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const resultado = await withClinicaContext(clinicaId, async (tx) => {
      const profissionaisLinhas = await tx
        .select({
          id: profissionais.id,
          nome: profissionais.nome,
          especialidade: profissionais.especialidade,
          ativo: profissionais.ativo,
        })
        .from(profissionais)
        .where(eq(profissionais.clinicaId, clinicaId))
        .orderBy(asc(profissionais.nome));

      const disponibilidadeLinhas = await tx
        .select({
          profissionalId: profissionalDisponibilidade.profissionalId,
          diaSemana: profissionalDisponibilidade.diaSemana,
          horaInicio: profissionalDisponibilidade.horaInicio,
          horaFim: profissionalDisponibilidade.horaFim,
        })
        .from(profissionalDisponibilidade)
        .where(eq(profissionalDisponibilidade.clinicaId, clinicaId));

      return profissionaisLinhas.map((profissional) => ({
        ...profissional,
        disponibilidade: disponibilidadeLinhas
          .filter((bloco) => bloco.profissionalId === profissional.id)
          .map((bloco) => ({
            diaSemana: bloco.diaSemana,
            horaInicio: bloco.horaInicio.slice(0, 5),
            horaFim: bloco.horaFim.slice(0, 5),
          })),
      }));
    });

    res.json(resultado);
  } catch (err) {
    next(err);
  }
});

profissionaisRouter.post("/", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { nome, especialidade, disponibilidade } = req.body ?? {};

    if (typeof nome !== "string" || !nome.trim()) {
      res.status(400).json({ error: "Campo 'nome' é obrigatório" });
      return;
    }

    if (typeof especialidade !== "string" || !especialidade.trim()) {
      res.status(400).json({ error: "Campo 'especialidade' é obrigatório" });
      return;
    }

    const blocos = validarDisponibilidade(disponibilidade);
    if (blocos === null) {
      res.status(400).json({ error: "Campo 'disponibilidade' inválido" });
      return;
    }

    const criado = await withClinicaContext(clinicaId, async (tx) => {
      const [profissionalCriado] = await tx
        .insert(profissionais)
        .values({ clinicaId, nome: nome.trim(), especialidade: especialidade.trim() })
        .returning({ id: profissionais.id });

      if (blocos.length > 0) {
        await tx.insert(profissionalDisponibilidade).values(
          blocos.map((bloco) => ({
            clinicaId,
            profissionalId: profissionalCriado.id,
            diaSemana: bloco.diaSemana,
            horaInicio: bloco.horaInicio,
            horaFim: bloco.horaFim,
          })),
        );
      }

      return profissionalCriado;
    });

    res.status(201).json({ id: criado.id });
  } catch (err) {
    next(err);
  }
});

profissionaisRouter.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    if (!req.clinicaId) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }
    const clinicaId = req.clinicaId;

    const { id } = req.params;
    const { nome, especialidade, ativo, disponibilidade } = req.body ?? {};

    const atualizacoes: Partial<{ nome: string; especialidade: string; ativo: boolean }> = {};

    if (nome !== undefined) {
      if (typeof nome !== "string" || !nome.trim()) {
        res.status(400).json({ error: "Campo 'nome' inválido" });
        return;
      }
      atualizacoes.nome = nome.trim();
    }

    if (especialidade !== undefined) {
      if (typeof especialidade !== "string" || !especialidade.trim()) {
        res.status(400).json({ error: "Campo 'especialidade' inválido" });
        return;
      }
      atualizacoes.especialidade = especialidade.trim();
    }

    if (ativo !== undefined) {
      if (typeof ativo !== "boolean") {
        res.status(400).json({ error: "Campo 'ativo' inválido" });
        return;
      }
      atualizacoes.ativo = ativo;
    }

    let blocos: BlocoDisponibilidade[] | null = null;
    if (disponibilidade !== undefined) {
      blocos = validarDisponibilidade(disponibilidade);
      if (blocos === null) {
        res.status(400).json({ error: "Campo 'disponibilidade' inválido" });
        return;
      }
    }

    if (Object.keys(atualizacoes).length === 0 && blocos === null) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const profissionalAtualizado = await withClinicaContext(clinicaId, async (tx) => {
      const [existente] = await tx
        .select({ id: profissionais.id })
        .from(profissionais)
        .where(and(eq(profissionais.id, id), eq(profissionais.clinicaId, clinicaId)));

      if (!existente) return null;

      if (Object.keys(atualizacoes).length > 0) {
        await tx
          .update(profissionais)
          .set(atualizacoes)
          .where(and(eq(profissionais.id, id), eq(profissionais.clinicaId, clinicaId)));
      }

      if (blocos !== null) {
        await tx
          .delete(profissionalDisponibilidade)
          .where(
            and(
              eq(profissionalDisponibilidade.profissionalId, id),
              eq(profissionalDisponibilidade.clinicaId, clinicaId),
            ),
          );

        if (blocos.length > 0) {
          await tx.insert(profissionalDisponibilidade).values(
            blocos.map((bloco) => ({
              clinicaId,
              profissionalId: id,
              diaSemana: bloco.diaSemana,
              horaInicio: bloco.horaInicio,
              horaFim: bloco.horaFim,
            })),
          );
        }
      }

      return { id };
    });

    if (!profissionalAtualizado) {
      res.status(404).json({ error: "Profissional não encontrado" });
      return;
    }

    res.json({ id: profissionalAtualizado.id });
  } catch (err) {
    next(err);
  }
});
