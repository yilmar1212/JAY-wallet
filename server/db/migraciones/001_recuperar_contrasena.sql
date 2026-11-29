-- Migración 001 · Recuperación de contraseña
-- Se ejecuta una sola vez sobre la base existente:  npm run migrar
-- (IF NOT EXISTS: si ya se ejecutó, no hace nada)

-- Enlaces para restablecer la contraseña. Se guarda el hash SHA-256 del token, nunca el token:
-- si alguien lee la base de datos, no puede usar los enlaces.
CREATE TABLE IF NOT EXISTS recuperaciones_contrasena (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expira_en   TIMESTAMPTZ NOT NULL,
  usado_en    TIMESTAMPTZ,                         -- cada enlace sirve una sola vez
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recuperaciones_usuario ON recuperaciones_contrasena(usuario_id);
