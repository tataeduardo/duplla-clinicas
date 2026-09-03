CREATE UNIQUE INDEX IF NOT EXISTS idx_clinicas_whatsapp_phone_number_id
    ON clinicas(whatsapp_phone_number_id) WHERE whatsapp_phone_number_id IS NOT NULL;
