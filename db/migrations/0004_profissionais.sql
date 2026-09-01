CREATE TABLE IF NOT EXISTS profissionais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    especialidade TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profissionais_clinica_id ON profissionais(clinica_id);

CREATE TABLE IF NOT EXISTS profissional_disponibilidade (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinica_id UUID NOT NULL REFERENCES clinicas(id) ON DELETE CASCADE,
    profissional_id UUID NOT NULL REFERENCES profissionais(id) ON DELETE CASCADE,
    dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profissional_disponibilidade_clinica_id ON profissional_disponibilidade(clinica_id);
CREATE INDEX IF NOT EXISTS idx_profissional_disponibilidade_profissional_id ON profissional_disponibilidade(profissional_id);

ALTER TABLE profissionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE profissional_disponibilidade ENABLE ROW LEVEL SECURITY;

ALTER TABLE profissionais FORCE ROW LEVEL SECURITY;
ALTER TABLE profissional_disponibilidade FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON profissionais
    USING (clinica_id = current_setting('app.clinica_id', true)::uuid);
CREATE POLICY tenant_isolation ON profissional_disponibilidade
    USING (clinica_id = current_setting('app.clinica_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON profissionais TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON profissional_disponibilidade TO duplla_app;
