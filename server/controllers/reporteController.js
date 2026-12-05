import pool from '../db/db.js';
import { responderError, ErrorNegocio } from './prestamoController.js';
import { fechaValida, hoyISO, fechaColombia } from '../utils/validaciones.js';
import { calcularRentabilidad, interesCobradoPorMes, gananciaPorMes, ultimosMeses } from '../utils/rentabilidad.js';
import { resumirRecaudo } from '../utils/recaudo.js';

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
         COALESCE(SUM(total_abonado) FILTER (WHERE estado <> 'anulado'), 0)   AS total_recuperado,
         COALESCE(SUM(ganancia_esperada) FILTER (WHERE estado <> 'anulado'), 0) AS ganancia_esperada,
         COALESCE(SUM(ganancia_cobrada) FILTER (WHERE estado <> 'anulado'), 0)  AS ganancia_cobrada,
         COALESCE(SUM(monto) FILTER (WHERE estado <> 'anulado'), 0)             AS capital_colocado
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
    const disponible = capital - capitalPrestado;

    // Ganancia por mes: interés cobrado en los últimos 6 meses (meses de Colombia), según la fecha de los abonos.
    // Para repartir bien un abono hay que conocer también los abonos anteriores del préstamo, así que se traen todos
    // los abonos y cuotas de los préstamos (no anulados) que tuvieron algún abono dentro de esos 6 meses.
    const meses = ultimosMeses(fechaColombia(), 6);
    const desde = `${meses[0]}-01`;
    const conAbonosRecientes = `p.usuario_id = $1 AND p.estado <> 'anulado'
      AND EXISTS (SELECT 1 FROM abonos r WHERE r.prestamo_id = p.id AND r.fecha >= $2)`;
    const [cuotas, abonos] = await Promise.all([
      pool.query(
        `SELECT cu.prestamo_id, cu.numero, cu.valor_cuota, cu.interes
         FROM cuotas cu JOIN prestamos p ON p.id = cu.prestamo_id
         WHERE ${conAbonosRecientes}`,
        [usuarioId, desde]
      ),
      pool.query(
        `SELECT a.id, a.prestamo_id, a.fecha, a.monto
         FROM abonos a JOIN prestamos p ON p.id = a.prestamo_id
         WHERE ${conAbonosRecientes}
         ORDER BY a.fecha, a.id`,
        [usuarioId, desde]
      ),
    ]);

    res.json({
      ok: true,
      estadisticas: {
        me_deben: meDeben,
        capital,
        disponible,
        proveedores: c.proveedores,
        prestamos: {
          activos: p.activos,
          por_vencer: p.por_vencer,
          en_mora: p.en_mora,
          pagados: p.pagados,
        },
        deudores_activos: p.deudores_activos,
        total_recuperado: Number(p.total_recuperado),
        // Ganancia = intereses de las cuotas (los préstamos anulados no cuentan)
        ganancia: {
          esperada: Number(p.ganancia_esperada),
          cobrada: Number(p.ganancia_cobrada),
          por_cobrar: (Math.round(Number(p.ganancia_esperada) * 100) - Math.round(Number(p.ganancia_cobrada) * 100)) / 100,
        },
        // Rentabilidad: ganancia frente al capital (sobre lo prestado y sobre todo el capital) y ganancia por mes
        rentabilidad: {
          ...calcularRentabilidad({
            capitalColocado: p.capital_colocado, gananciaEsperada: p.ganancia_esperada, gananciaCobrada: p.ganancia_cobrada,
            capitalPrestado, disponible,
          }),
          ganancia_por_mes: gananciaPorMes(interesCobradoPorMes(cuotas.rows, abonos.rows), meses),
        },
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

// Consulta el recaudo de un usuario en una fecha ('AAAA-MM-DD').
// Se exporta para reutilizarla en el SMS diario del prestamista.
// Lo que falta por cobrar es el estado actual de las cuotas (no una foto del pasado).
export async function consultarRecaudo(db, usuarioId, fecha) {
  const [porCobrar, cobrado, programado] = await Promise.all([
    db.query(
      `SELECT c.id AS cuota_id, c.numero, c.fecha_vencimiento, c.valor_cuota, c.valor_pagado,
              c.valor_cuota - c.valor_pagado AS pendiente,
              p.id AS prestamo_id, p.numero_cuotas, d.id AS deudor_id, d.nombre, d.telefono
       FROM cuotas c
       JOIN prestamos p ON p.id = c.prestamo_id
       JOIN deudores d  ON d.id = p.deudor_id
       WHERE p.usuario_id = $1 AND p.estado = 'activo'
         AND c.valor_pagado < c.valor_cuota AND c.fecha_vencimiento <= $2
       ORDER BY c.fecha_vencimiento, d.nombre, c.numero`,
      [usuarioId, fecha]
    ),
    db.query(
      `SELECT a.id, a.monto, a.fecha, a.nota, p.id AS prestamo_id, d.id AS deudor_id, d.nombre
       FROM abonos a
       JOIN prestamos p ON p.id = a.prestamo_id
       JOIN deudores d  ON d.id = p.deudor_id
       WHERE p.usuario_id = $1 AND p.estado <> 'anulado' AND a.fecha = $2
       ORDER BY a.id`,
      [usuarioId, fecha]
    ),
    db.query(
      `SELECT COUNT(*)::int AS cuotas, COALESCE(SUM(c.valor_cuota), 0) AS total
       FROM cuotas c JOIN prestamos p ON p.id = c.prestamo_id
       WHERE p.usuario_id = $1 AND p.estado <> 'anulado' AND c.fecha_vencimiento = $2`,
      [usuarioId, fecha]
    ),
  ]);
  return resumirRecaudo({ porCobrar: porCobrar.rows, cobrado: cobrado.rows, programado: programado.rows[0] }, fecha);
}

// GET /api/recaudo?fecha=AAAA-MM-DD  (sin fecha = hoy)
// Recaudo del día: cuotas por cobrar (del día y atrasadas), abonos recibidos y totales.
export const obtenerRecaudo = async (req, res) => {
  try {
    const fecha = req.query.fecha || hoyISO();
    if (!fechaValida(fecha)) throw new ErrorNegocio('La fecha debe tener el formato AAAA-MM-DD');
    const recaudo = await consultarRecaudo(pool, req.usuario.id, fecha);
    res.json({ ok: true, ...recaudo });
  } catch (error) {
    responderError(res, error, 'Error al obtener el recaudo del día');
  }
};
