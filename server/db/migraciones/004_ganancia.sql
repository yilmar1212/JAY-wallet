-- Migración 004 · Ganancia de cada préstamo (pedido del profesor: "cuánto se gana con el préstamo")
-- Se ejecuta sobre la base existente:  npm run migrar   (después de la 003)
-- Vuelve a crear la vista v_prestamos_saldo igual que la 003, con dos columnas más al final:
-- ganancia_esperada y ganancia_cobrada. Se puede correr varias veces.
DROP VIEW IF EXISTS v_prestamos_saldo;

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
