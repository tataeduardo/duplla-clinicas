DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'duplla_app') THEN
    CREATE ROLE duplla_app LOGIN PASSWORD 'duplla_app_dev_password';
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON base_conhecimento TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON leads TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON conversas TO duplla_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON agendamentos TO duplla_app;
GRANT SELECT, INSERT, UPDATE ON clinicas TO duplla_app;
GRANT USAGE ON SCHEMA public TO duplla_app;
