ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS profissional_id UUID
    REFERENCES profissionais(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_agendamentos_profissional_id ON agendamentos(profissional_id);
