-- Migración 002 · Cuotas en los préstamos
-- Se ejecuta sobre la base existente:  npm run migrar
-- (IF NOT EXISTS / NOT EXISTS: si ya se ejecutó, no hace nada ni duplica cuotas)

-- a) Cómo se paga cada préstamo
ALTER TABLE prestamos
  ADD COLUMN IF NOT EXISTS tipo_cuota VARCHAR(20) NOT NULL DEFAULT 'solo_capital'
    CHECK (tipo_cuota IN ('interes_capital', 'solo_interes', 'solo_capital')),
  ADD COLUMN IF NOT EXISTS frecuencia VARCHAR(10) NOT NULL DEFAULT 'mensual'
    CHECK (frecuencia IN ('diaria', 'semanal', 'quincenal', 'mensual')),
  ADD COLUMN IF NOT EXISTS numero_cuotas INTEGER NOT NULL DEFAULT 1
    CHECK (numero_cuotas BETWEEN 1 AND 360);

-- b) Plan de cuotas de cada préstamo.
-- El estado (pendiente, parcial, pagada, vencida) NO se guarda: se calcula al consultar
-- con valor_pagado, valor_cuota y fecha_vencimiento.
CREATE TABLE IF NOT EXISTS cuotas (
  id                     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prestamo_id            INTEGER NOT NULL REFERENCES prestamos(id) ON DELETE CASCADE,
  numero                 INTEGER NOT NULL CHECK (numero >= 1),
  fecha_vencimiento      DATE NOT NULL,
  valor_cuota            NUMERIC(14,2) NOT NULL,
  interes                NUMERIC(14,2) NOT NULL,
  capital                NUMERIC(14,2) NOT NULL,
  saldo_capital_despues  NUMERIC(14,2) NOT NULL,
  valor_pagado           NUMERIC(14,2) NOT NULL DEFAULT 0,
  creado_en              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (prestamo_id, numero),
  CHECK (valor_pagado >= 0 AND valor_pagado <= valor_cuota)
);

CREATE INDEX IF NOT EXISTS idx_cuotas_prestamo    ON cuotas(prestamo_id);
CREATE INDEX IF NOT EXISTS idx_cuotas_vencimiento ON cuotas(fecha_vencimiento);

-- c) Préstamos que ya existían: una sola cuota por el capital, con lo ya abonado.
-- Solo para préstamos que todavía no tienen cuotas (correr dos veces no duplica).
-- LEAST protege el CHECK por si algún préstamo antiguo tiene abonos mayores al monto.
INSERT INTO cuotas (prestamo_id, numero, fecha_vencimiento, valor_cuota, interes, capital,
                    saldo_capital_despues, valor_pagado)
SELECT p.id, 1, p.fecha_vencimiento, p.monto, 0, p.monto, 0,
       LEAST(COALESCE((SELECT SUM(a.monto) FROM abonos a WHERE a.prestamo_id = p.id), 0), p.monto)
FROM prestamos p
WHERE NOT EXISTS (SELECT 1 FROM cuotas c WHERE c.prestamo_id = p.id);
