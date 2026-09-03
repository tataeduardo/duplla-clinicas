ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id TEXT;
ALTER TABLE clinicas ADD COLUMN IF NOT EXISTS whatsapp_access_token TEXT;

ALTER TABLE conversas ADD COLUMN IF NOT EXISTS whatsapp_message_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversas_whatsapp_message_id
    ON conversas(whatsapp_message_id) WHERE whatsapp_message_id IS NOT NULL;
