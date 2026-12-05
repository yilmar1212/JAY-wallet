-- JAY-wallet · Esquema de base de datos (PostgreSQL / Neon)
-- Un solo tipo de usuario: el prestamista. Los deudores son datos, no usuarios.

-- 1. Usuarios (prestamistas)
CREATE TABLE usuarios (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre           VARCHAR(120) NOT NULL,
  correo           VARCHAR(255) NOT NULL UNIQUE,
  contrasena_hash  VARCHAR(255) NOT NULL,          -- nunca la contraseña en claro
  telefono         VARCHAR(20),                    -- opcional, E.164 (+573001234567): SMS diario del recaudo (migración 005)
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Deudores (personas a quienes se presta). Cada uno pertenece a un prestamista.
CREATE TABLE deudores (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre      VARCHAR(120) NOT NULL,
  documento   VARCHAR(30),
  telefono    VARCHAR(30),
  direccion   VARCHAR(255),
  correo      VARCHAR(255),
  notas       TEXT,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, documento)                   -- no repetir el mismo documento por prestamista
);

-- 3. Préstamos. El codeudor es otro registro de deudores (opcional).
CREATE TABLE prestamos (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id         INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  deudor_id          INTEGER NOT NULL REFERENCES deudores(id) ON DELETE RESTRICT,
  codeudor_id        INTEGER REFERENCES deudores(id) ON DELETE SET NULL,
  monto              NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  tasa_interes       NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (tasa_interes >= 0),  -- % mensual
  fecha_inicio       DATE NOT NULL,
  fecha_vencimiento  DATE NOT NULL,
  -- "vencido" NO se guarda: se calcula (activo + fecha_vencimiento pasada)
  estado             VARCHAR(10) NOT NULL DEFAULT 'activo'
                     CHECK (estado IN ('activo', 'pagado', 'anulado')),
  -- Plan de pago (migración 002)
  tipo_cuota         VARCHAR(20) NOT NULL DEFAULT 'solo_capital'
                     CHECK (tipo_cuota IN ('interes_capital', 'solo_interes', 'solo_capital')),
  frecuencia         VARCHAR(10) NOT NULL DEFAULT 'mensual'
                     CHECK (frecuencia IN ('diaria', 'semanal', 'quincenal', 'mensual')),
  numero_cuotas      INTEGER NOT NULL DEFAULT 1 CHECK (numero_cuotas BETWEEN 1 AND 360),
  notas              TEXT,
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fecha_vencimiento >= fecha_inicio),
  CHECK (codeudor_id IS NULL OR codeudor_id <> deudor_id)
);

-- 4. Abonos (pagos parciales o totales de un préstamo)
CREATE TABLE abonos (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prestamo_id  INTEGER NOT NULL REFERENCES prestamos(id) ON DELETE CASCADE,
  monto        NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  fecha        DATE NOT NULL DEFAULT CURRENT_DATE,
  nota         TEXT,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4b. Cuotas (plan de pago de cada préstamo, migración 002).
-- El estado (pendiente, parcial, pagada, vencida) NO se guarda: se calcula al consultar.
CREATE TABLE cuotas (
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

-- 5. Proveedores (entidades que aportan capital al prestamista)
CREATE TABLE proveedores (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  entidad       VARCHAR(120) NOT NULL,
  monto         NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  tasa_interes  NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (tasa_interes >= 0),
  plazo_meses   INTEGER CHECK (plazo_meses > 0),
  fecha_inicio  DATE NOT NULL,
  fecha_fin     DATE,
  notas         TEXT,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio)
);

-- 6. Soportes (pagaré, comprobante, foto). Se guarda la URL, no el archivo.
CREATE TABLE soportes (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prestamo_id  INTEGER NOT NULL REFERENCES prestamos(id) ON DELETE CASCADE,
  descripcion  VARCHAR(200),
  url_archivo  VARCHAR(500) NOT NULL,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para las búsquedas más frecuentes
CREATE INDEX idx_deudores_usuario     ON deudores(usuario_id);
CREATE INDEX idx_prestamos_usuario    ON prestamos(usuario_id);
CREATE INDEX idx_prestamos_deudor     ON prestamos(deudor_id);
CREATE INDEX idx_prestamos_estado_venc ON prestamos(estado, fecha_vencimiento);
CREATE INDEX idx_abonos_prestamo      ON abonos(prestamo_id);
CREATE INDEX idx_cuotas_prestamo      ON cuotas(prestamo_id);
CREATE INDEX idx_cuotas_vencimiento   ON cuotas(fecha_vencimiento);
CREATE INDEX idx_proveedores_usuario  ON proveedores(usuario_id);
CREATE INDEX idx_soportes_prestamo    ON soportes(prestamo_id);

-- Vista: saldo, próximo vencimiento, mora y ganancia de cada préstamo, calculados desde sus cuotas (migraciones 003 y 004)
-- total_abonado        -> suma de los abonos recibidos
-- total_a_pagar        -> suma de todas las cuotas (capital + interés)
-- saldo_pendiente      -> lo que falta por pagar de las cuotas (capital + interés)
-- saldo_capital        -> capital que sigue prestado (cada pago cubre primero el interés de su cuota)
-- proximo_vencimiento  -> fecha de la cuota sin pagar más antigua
-- cuotas_vencidas      -> cuotas sin pagar completas con la fecha pasada
-- vencido              -> préstamo activo con al menos una cuota vencida
-- ganancia_esperada    -> intereses de todas las cuotas: lo que se gana si se paga todo
-- ganancia_cobrada     -> intereses ya cobrados (cada pago cubre primero el interés de su cuota)
-- Si un préstamo no tuviera cuotas, se usa el cálculo anterior (monto - abonos, fecha de vencimiento).
CREATE VIEW v_prestamos_saldo AS
SELECT
  p.*,
  COALESCE(a.total_abonado, 0)                                          AS total_abonado,
  COALESCE(c.total_a_pagar, p.monto)                                    AS total_a_pagar,
  COALESCE(c.total_a_pagar - c.total_pagado, p.monto - COALESCE(a.total_abonado, 0)) AS saldo_pendiente,
  COALESCE(c.saldo_capital, p.monto - COALESCE(a.total_abonado, 0))     AS saldo_capital,
  CASE WHEN c.total_a_pagar IS NULL THEN p.fecha_vencimiento
       ELSE c.proximo_vencimiento END                                   AS proximo_vencimiento,
  c.cuotas_vencidas,
  (p.estado = 'activo' AND CASE WHEN c.total_a_pagar IS NULL THEN p.fecha_vencimiento < CURRENT_DATE
                                ELSE c.cuotas_vencidas > 0 END)         AS vencido,
  COALESCE(c.ganancia_esperada, 0)                                      AS ganancia_esperada,
  COALESCE(c.ganancia_cobrada, 0)                                       AS ganancia_cobrada
FROM prestamos p
LEFT JOIN LATERAL (
  SELECT SUM(ab.monto) AS total_abonado FROM abonos ab WHERE ab.prestamo_id = p.id
) a ON true
LEFT JOIN LATERAL (
  SELECT
    SUM(cu.valor_cuota)                                                          AS total_a_pagar,
    SUM(cu.valor_pagado)                                                         AS total_pagado,
    p.monto - SUM(LEAST(GREATEST(cu.valor_pagado - cu.interes, 0), cu.capital))  AS saldo_capital,
    MIN(cu.fecha_vencimiento) FILTER (WHERE cu.valor_pagado < cu.valor_cuota)    AS proximo_vencimiento,
    COUNT(*) FILTER (WHERE cu.valor_pagado < cu.valor_cuota
                       AND cu.fecha_vencimiento < CURRENT_DATE)::int             AS cuotas_vencidas,
    SUM(cu.interes)                                                              AS ganancia_esperada,
    SUM(LEAST(cu.valor_pagado, cu.interes))                                      AS ganancia_cobrada
  FROM cuotas cu WHERE cu.prestamo_id = p.id
) c ON true;
