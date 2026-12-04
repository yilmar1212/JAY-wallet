import pool from '../db/db.js';
import { responderError, ErrorNegocio } from './prestamoController.js';

// GET /api/estadisticas
// "Me deben" = saldo pendiente de los préstamos activos (capital + intereses de las cuotas que faltan).
// "Capital" = suma de lo aportado por los proveedores; "Disponible" = capital - capital prestado que no ha vuelto.
// (Los intereses por cobrar no salieron de la caja, por eso no se restan del disponible.)
export const obtenerEstadisticas = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;

    // Resumen de los préstamos desde la vista v_prestamos_saldo (ahí se calculan el saldo y si está vencido)
    const { rows: [p] } = await pool.query(
      `SELECT
         COALESCE(SUM(saldo_pendiente) FILTER (WHERE estado = 'activo'), 0)   AS me_deben,
         COALESCE(SUM(saldo_capital) FILTER (WHERE estado = 'activo'), 0)     AS capital_prestado,
         COUNT(*) FILTER (WHERE estado = 'activo')::int                       AS activos,
         COUNT(*) FILTER (WHERE estado = 'activo' AND NOT vencido)::int       AS por_vencer,
         COUNT(*) FILTER (WHERE vencido)::int                                 AS en_mora,
         COUNT(*) FILTER (WHERE estado = 'pagado')::int                       AS pagados,
         COUNT(DISTINCT deudor_id) FILTER (WHERE estado = 'activo')::int      AS deudores_activos,
         COALESCE(SUM(total_abonado) FILTER (WHERE estado <> 'anulado'), 0)   AS total_recuperado
       FROM v_prestamos_saldo
       WHERE usuario_id = $1`,
      [usuarioId]
    );

    // Capital total aportado por las fuentes de capital (proveedores)
    const { rows: [c] } = await pool.query(
      'SELECT COALESCE(SUM(monto), 0) AS capital, COUNT(*)::int AS proveedores FROM proveedores WHERE usuario_id = $1',
      [usuarioId]
    );

    const meDeben = Number(p.me_deben);
    const capital = Number(c.capital);
    const capitalPrestado = Number(p.capital_prestado);

    res.json({
      ok: true,
      estadisticas: {
        me_deben: meDeben,
        capital,
        disponible: capital - capitalPrestado,
        proveedores: c.proveedores,
        prestamos: {
          activos: p.activos,
          por_vencer: p.por_vencer,
          en_mora: p.en_mora,
          pagados: p.pagados,
        },
        deudores_activos: p.deudores_activos,
        total_recuperado: Number(p.total_recuperado),
      },
    });
  } catch (error) {
    responderError(res, error, 'Error al calcular las estadísticas');
  }
};

// GET /api/historial?mes=YYYY-MM
// Movimientos del mes: préstamos entregados, abonos recibidos y vencimientos de cuotas.
export const obtenerHistorial = async (req, res) => {
  try {
    const mes = req.query.mes;
    // Se valida el formato del mes para no armar fechas inválidas
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes || '')) throw new ErrorNegocio('El mes debe tener el formato AAAA-MM');
    const inicio = `${mes}-01`;

    // Une en una sola lista tres tipos de movimiento del mes: préstamos entregados, abonos recibidos
    // y cuotas que vencen (de préstamos activos). Los préstamos anulados no se muestran.
    // En un vencimiento, monto = lo que falta por pagar de esa cuota y cuota_numero = su número.
    const { rows } = await pool.query(
      `WITH rango AS (SELECT $2::date AS desde, ($2::date + INTERVAL '1 month')::date AS hasta)
       SELECT * FROM (
         SELECT 'prestamo' AS tipo, p.id AS prestamo_id, d.id AS deudor_id, d.nombre,
                p.fecha_inicio AS fecha, p.monto, p.estado, false AS vencido, NULL::int AS cuota_numero
         FROM prestamos p JOIN deudores d ON d.id = p.deudor_id, rango
         WHERE p.usuario_id = $1 AND p.estado <> 'anulado'
           AND p.fecha_inicio >= rango.desde AND p.fecha_inicio < rango.hasta
         UNION ALL
         SELECT 'abono', p.id, d.id, d.nombre, a.fecha, a.monto, p.estado, false, NULL
         FROM abonos a JOIN prestamos p ON p.id = a.prestamo_id JOIN deudores d ON d.id = p.deudor_id, rango
         WHERE p.usuario_id = $1 AND p.estado <> 'anulado'
           AND a.fecha >= rango.desde AND a.fecha < rango.hasta
         UNION ALL
         SELECT 'vencimiento', p.id, d.id, d.nombre, c.fecha_vencimiento, c.valor_cuota - c.valor_pagado, p.estado,
                (c.fecha_vencimiento < CURRENT_DATE), c.numero
         FROM cuotas c JOIN prestamos p ON p.id = c.prestamo_id JOIN deudores d ON d.id = p.deudor_id, rango
         WHERE p.usuario_id = $1 AND p.estado = 'activo' AND c.valor_pagado < c.valor_cuota
           AND c.fecha_vencimiento >= rango.desde AND c.fecha_vencimiento < rango.hasta
       ) m
       ORDER BY fecha DESC, tipo`,
      [req.usuario.id, inicio]
    );

    res.json({ ok: true, mes, movimientos: rows });
  } catch (error) {
    responderError(res, error, 'Error al obtener el historial');
  }
};
