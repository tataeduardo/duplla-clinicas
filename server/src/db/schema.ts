import {
  boolean,
  jsonb,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const clinicas = pgTable("clinicas", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  tipo: text("tipo"),
  telefoneWhatsapp: text("telefone_whatsapp").unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  promptCustomizado: text("prompt_customizado"),
  horarioFuncionamento: jsonb("horario_funcionamento"),
  duracaoPadraoMinutos: smallint("duracao_padrao_minutos").notNull().default(30),
  antecedenciaMinimaHoras: smallint("antecedencia_minima_horas").notNull().default(0),
  servicosPrestados: text("servicos_prestados").array(),
  whatsappPhoneNumberId: text("whatsapp_phone_number_id"),
  whatsappAccessToken: text("whatsapp_access_token"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const baseConhecimento = pgTable("base_conhecimento", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  titulo: text("titulo").notNull(),
  conteudo: text("conteudo").notNull(),
  tags: text("tags").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
    telefone: text("telefone").notNull(),
    nome: text("nome"),
    status: text("status").notNull().default("novo"),
    origem: text("origem"),
    agentePausado: boolean("agente_pausado").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    clinicaTelefoneUnico: unique().on(table.clinicaId, table.telefone),
  }),
);

export const conversas = pgTable("conversas", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  papel: text("papel").notNull(),
  conteudo: text("conteudo").notNull(),
  // unicidade parcial (WHERE NOT NULL) aplicada só via migration 0007, não modelável como unique() aqui
  whatsappMessageId: text("whatsapp_message_id"),
  enviadoPorHumano: boolean("enviado_por_humano").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agendamentos = pgTable("agendamentos", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  profissionalId: uuid("profissional_id").references(() => profissionais.id, { onDelete: "set null" }),
  dataHora: timestamp("data_hora", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("confirmado"),
  observacoes: text("observacoes"),
  origem: text("origem"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profissionais = pgTable("profissionais", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(),
  especialidade: text("especialidade").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profissionalDisponibilidade = pgTable("profissional_disponibilidade", {
  id: uuid("id").primaryKey().defaultRandom(),
  clinicaId: uuid("clinica_id").notNull().references(() => clinicas.id, { onDelete: "cascade" }),
  profissionalId: uuid("profissional_id")
    .notNull()
    .references(() => profissionais.id, { onDelete: "cascade" }),
  diaSemana: smallint("dia_semana").notNull(),
  horaInicio: time("hora_inicio").notNull(),
  horaFim: time("hora_fim").notNull(),
});
