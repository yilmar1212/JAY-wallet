-- Migración 005 · Teléfono del prestamista para el SMS diario con el recaudo del día
-- Se ejecuta sobre la base existente:  npm run migrar   (IF NOT EXISTS: se puede correr varias veces)
-- Es opcional: solo los prestamistas con teléfono reciben el SMS.
-- Se guarda en formato internacional E.164 (ej. +573001234567), que es el que pide Twilio.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(20);
