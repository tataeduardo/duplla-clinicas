ALTER TABLE leads ADD COLUMN IF NOT EXISTS agente_pausado BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE conversas ADD COLUMN IF NOT EXISTS enviado_por_humano BOOLEAN NOT NULL DEFAULT false;

UPDATE leads SET agente_pausado = true, status = 'novo'
WHERE status = 'aguardando_humano';
