import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./client.js";
import { agendamentos, clinicas, conversas, leads } from "./schema.js";
import { withClinicaContext } from "./tenant-context.js";

const EMAIL_DEV = "dona@clinicasorriso.com.br";
const SENHA_DEV = "duplla123";

function horasAtras(horas: number): Date {
  return new Date(Date.now() - horas * 60 * 60 * 1000);
}

function horarioHoje(hora: number): Date {
  const data = new Date();
  data.setHours(hora, 0, 0, 0);
  return data;
}

async function seedDadosDeExemplo(clinicaId: string) {
  await withClinicaContext(clinicaId, async (tx) => {
    const [{ total }] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(leads)
      .where(eq(leads.clinicaId, clinicaId));

    if (Number(total) > 0) {
      console.log("dados de exemplo já existem, pulando seed de negócio");
      return;
    }

    const leadsSeed = [
      { nome: "Marina Costa", telefone: "+5511912340001", status: "convertido", criadoHorasAtras: 240 },
      { nome: "Rafael Nunes", telefone: "+5511912340002", status: "qualificado", criadoHorasAtras: 200 },
      { nome: "Juliana Alves", telefone: "+5511912340003", status: "novo", criadoHorasAtras: 10 },
      { nome: "Pedro Menezes", telefone: "+5511912340004", status: "novo", criadoHorasAtras: 5 },
      { nome: "Camila Duarte", telefone: "+5511912340005", status: "convertido", criadoHorasAtras: 80 },
      { nome: "Bruno Ferreira", telefone: "+5511912340006", status: "convertido", criadoHorasAtras: 300 },
      { nome: "Larissa Prado", telefone: "+5511912340007", status: "qualificado", criadoHorasAtras: 30 },
      { nome: "Diego Martins", telefone: "+5511912340008", status: "qualificado", criadoHorasAtras: 150 },
    ] as const;

    const leadsInseridos = await tx
      .insert(leads)
      .values(
        leadsSeed.map((lead) => ({
          clinicaId,
          nome: lead.nome,
          telefone: lead.telefone,
          status: lead.status,
          origem: "whatsapp",
          createdAt: horasAtras(lead.criadoHorasAtras),
        })),
      )
      .returning({ id: leads.id, nome: leads.nome });

    function encontrarLeadId(nome: string): string {
      const lead = leadsInseridos.find((item) => item.nome === nome);
      if (!lead) {
        throw new Error(`lead de seed não encontrado: ${nome}`);
      }
      return lead.id;
    }

    await tx.insert(conversas).values([
      {
        clinicaId,
        leadId: encontrarLeadId("Juliana Alves"),
        papel: "user",
        conteudo: "Oi, gostaria de saber mais sobre harmonização facial",
        createdAt: horasAtras(2),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Juliana Alves"),
        papel: "assistant",
        conteudo: "Olá Juliana! Claro, posso te passar mais detalhes.",
        createdAt: horasAtras(1.9),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Pedro Menezes"),
        papel: "user",
        conteudo: "Quanto custa uma limpeza de pele?",
        createdAt: horasAtras(0.5),
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Camila Duarte"),
        papel: "user",
        conteudo: "Vocês atendem convênio odontológico?",
        createdAt: horasAtras(30),
      },
    ]);

    const hoje = new Date();
    const diaSemana = hoje.getDay();
    const deslocamentoSegunda = diaSemana === 0 ? -6 : 1 - diaSemana;
    const segunda = new Date(hoje);
    segunda.setDate(segunda.getDate() + deslocamentoSegunda);
    segunda.setHours(0, 0, 0, 0);

    function horarioNaSemana(diasAposSegunda: number, hora: number): Date {
      const data = new Date(segunda);
      data.setDate(data.getDate() + diasAposSegunda);
      data.setHours(hora, 0, 0, 0);
      return data;
    }

    await tx.insert(agendamentos).values([
      {
        clinicaId,
        leadId: encontrarLeadId("Marina Costa"),
        dataHora: horarioNaSemana(0, 9),
        status: "concluido",
        observacoes: "Clareamento dental",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Rafael Nunes"),
        dataHora: horarioNaSemana(1, 14),
        status: "confirmado",
        observacoes: "Avaliação odontológica",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Bruno Ferreira"),
        dataHora: horarioNaSemana(2, 10),
        status: "concluido",
        observacoes: "Extração de siso",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Camila Duarte"),
        dataHora: horarioNaSemana(3, 16),
        status: "confirmado",
        observacoes: "Consulta de retorno",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Diego Martins"),
        dataHora: horarioHoje(15),
        status: "confirmado",
        observacoes: "Tratamento de canal",
      },
      {
        clinicaId,
        leadId: encontrarLeadId("Larissa Prado"),
        dataHora: horarioNaSemana(4, 11),
        status: "cancelado",
        observacoes: "Botox",
      },
    ]);

    console.log("dados de exemplo (leads, conversas, agendamentos) inseridos");
  });
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("O script de seed não deve rodar em produção.");
  }

  const passwordHash = await bcrypt.hash(SENHA_DEV, 10);

  const [existente] = await db
    .select({ id: clinicas.id })
    .from(clinicas)
    .where(eq(clinicas.email, EMAIL_DEV));

  let clinicaId: string;

  if (existente) {
    await db.update(clinicas).set({ passwordHash }).where(eq(clinicas.id, existente.id));
    clinicaId = existente.id;
    console.log(`clínica de desenvolvimento atualizada: ${EMAIL_DEV}`);
  } else {
    const [nova] = await db
      .insert(clinicas)
      .values({
        nome: "Clínica Sorriso",
        tipo: "odontologica",
        email: EMAIL_DEV,
        passwordHash,
      })
      .returning({ id: clinicas.id });
    clinicaId = nova.id;
    console.log(`clínica de desenvolvimento criada: ${EMAIL_DEV} / senha: ${SENHA_DEV}`);
  }

  await seedDadosDeExemplo(clinicaId);

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
