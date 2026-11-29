import pool from '../db/db.js';
import { dineroValido, tasaValida, fechaValida, idValido, limpiar, hoyISO } from '../utils/validaciones.js';

// Error con mensaje para el usuario y código HTTP
export class ErrorNegocio extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

// Valida e inserta un préstamo usando la conexión recibida (puede estar dentro de una transacción).
// Comprueba que el deudor y el codeudor pertenezcan al usuario autenticado.
export async function insertarPrestamo(db, usuarioId, deudorId, datos = {}) {
  const monto = dineroValido(datos.monto);
  if (!monto) throw new ErrorNegocio('El monto debe ser un número mayor que 0');

  const tasa = tasaValida(datos.tasa_interes);
  if (tasa === null) throw new ErrorNegocio('El interés debe estar entre 0 y 100 %');

  const fechaInicio = datos.fecha_inicio || hoyISO();
  if (!fechaValida(fechaInicio)) throw new ErrorNegocio('La fecha del préstamo no es válida');
  if (!fechaValida(datos.fecha_vencimiento)) throw new ErrorNegocio('La fecha de vencimiento no es válida');
  // Regla de negocio 2 (PROPUESTA.md): el vencimiento debe ser estrictamente posterior al inicio
  if (datos.fecha_vencimiento < fechaInicio) {
    throw new ErrorNegocio('La fecha de vencimiento no puede ser anterior a la fecha de inicio');
  }
  if (datos.fecha_vencimiento === fechaInicio) {
    throw new ErrorNegocio('La fecha de vencimiento debe ser posterior a la fecha de inicio, no pueden ser el mismo día');
  }

  let codeudorId = null;
  if (datos.codeudor_id !== undefined && datos.codeudor_id !== null && datos.codeudor_id !== '') {
    codeudorId = idValido(datos.codeudor_id);
    if (!codeudorId) throw new ErrorNegocio('El codeudor no es válido');
    if (codeudorId === deudorId) throw new ErrorNegocio('El codeudor debe ser una persona distinta al deudor');
    const existe = await db.query('SELECT 1 FROM deudores WHERE id = $1 AND usuario_id = $2', [codeudorId, usuarioId]);
    if (existe.rowCount === 0) throw new ErrorNegocio('El codeudor no existe', 404);
  }

  const resultado = await db.query(
    `INSERT INTO prestamos (usuario_id, deudor_id, codeudor_id, monto, tasa_interes, fecha_inicio, fecha_vencimiento, notas)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [usuarioId, deudorId, codeudorId, monto, tasa, fechaInicio, datos.fecha_vencimiento, limpiar(datos.notas)]
  );
  return resultado.rows[0];
}

// Responde según el tipo de error
export function responderError(res, error, mensajeGenerico) {
  if (error instanceof ErrorNegocio) {
    return res.status(error.status).json({ ok: false, mensaje: error.message });
  }
  console.error(error);
  return res.status(500).json({ ok: false, mensaje: mensajeGenerico });
}

// POST /api/prestamos  { deudor_id, monto, tasa_interes, fecha_inicio, fecha_vencimiento, codeudor_id }
export const crearPrestamo = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const deudorId = idValido(req.body.deudor_id);
    if (!deudorId) throw new ErrorNegocio('Falta el deudor');

    const deudor = await pool.query('SELECT 1 FROM deudores WHERE id = $1 AND usuario_id = $2', [deudorId, usuarioId]);
    if (deudor.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    const prestamo = await insertarPrestamo(pool, usuarioId, deudorId, req.body);
    res.status(201).json({ ok: true, mensaje: 'Préstamo registrado', prestamo });
  } catch (error) {
    responderError(res, error, 'Error al registrar el préstamo');
  }
};

// POST /api/prestamos/:id/abonos  { monto, fecha, nota }
// Si el abono deja el saldo en 0, el préstamo pasa a "pagado".
export const registrarAbono = async (req, res) => {
  const cliente = await pool.connect();
  try {
    const usuarioId = req.usuario.id;
    const prestamoId = idValido(req.params.id);
    if (!prestamoId) throw new ErrorNegocio('Préstamo no válido');

    const monto = dineroValido(req.body.monto);
    if (!monto) throw new ErrorNegocio('El abono debe ser un número mayor que 0');
    const fecha = req.body.fecha || hoyISO();
    if (!fechaValida(fecha)) throw new ErrorNegocio('La fecha del abono no es válida');

    await cliente.query('BEGIN');
    // FOR UPDATE bloquea el préstamo para que dos abonos simultáneos no pasen el saldo
    const prestamo = await cliente.query(
      'SELECT id, estado, fecha_inicio FROM prestamos WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
      [prestamoId, usuarioId]
    );
    if (prestamo.rowCount === 0) throw new ErrorNegocio('El préstamo no existe', 404);
    if (prestamo.rows[0].estado !== 'activo') throw new ErrorNegocio('Solo se pueden registrar abonos a préstamos activos');
    if (fecha < prestamo.rows[0].fecha_inicio) throw new ErrorNegocio('El abono no puede ser anterior a la fecha del préstamo');

    const { rows: [saldo] } = await cliente.query(
      'SELECT saldo_pendiente FROM v_prestamos_saldo WHERE id = $1', [prestamoId]
    );
    // Regla de negocio 1 (PROPUESTA.md): no se permiten abonos mayores al saldo pendiente
    if (monto > Number(saldo.saldo_pendiente)) {
      throw new ErrorNegocio(`El abono excede el saldo pendiente actual ($ ${Number(saldo.saldo_pendiente).toLocaleString('es-CO')})`);
    }

    const abono = await cliente.query(
      'INSERT INTO abonos (prestamo_id, monto, fecha, nota) VALUES ($1, $2, $3, $4) RETURNING *',
      [prestamoId, monto, fecha, limpiar(req.body.nota)]
    );

    const quedaPagado = Number(saldo.saldo_pendiente) - monto <= 0;
    if (quedaPagado) {
      await cliente.query("UPDATE prestamos SET estado = 'pagado' WHERE id = $1", [prestamoId]);
    }
    await cliente.query('COMMIT');

    res.status(201).json({
      ok: true,
      mensaje: quedaPagado ? 'Abono registrado. El préstamo quedó pagado.' : 'Abono registrado',
      abono: abono.rows[0],
      prestamo_pagado: quedaPagado,
    });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    responderError(res, error, 'Error al registrar el abono');
  } finally {
    cliente.release();
  }
};
