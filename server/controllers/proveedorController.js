import pool from '../db/db.js';
import { limpiar, dineroValido, tasaValida, fechaValida, idValido, hoyISO } from '../utils/validaciones.js';
import { responderError, ErrorNegocio } from './prestamoController.js';

// GET /api/proveedores  -> fuentes de capital del usuario
export const obtenerProveedores = async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM proveedores WHERE usuario_id = $1 ORDER BY fecha_inicio DESC, id DESC',
      [req.usuario.id]
    );
    res.json({ ok: true, proveedores: rows });
  } catch (error) {
    responderError(res, error, 'Error al obtener los proveedores');
  }
};

// POST /api/proveedores  { entidad, monto, tasa_interes, plazo_meses, fecha_inicio, notas }
// La fecha de fin se calcula sumando el plazo a la fecha de inicio.
export const crearProveedor = async (req, res) => {
  try {
    // Validaciones: entidad obligatoria, monto > 0, interés entre 0 y 100 % y plazo entre 1 y 360 meses
    const entidad = limpiar(req.body.entidad);
    if (!entidad) throw new ErrorNegocio('Indica la entidad');
    const monto = dineroValido(req.body.monto);
    if (!monto) throw new ErrorNegocio('El monto debe ser un número mayor que 0');
    const tasa = tasaValida(req.body.tasa_interes);
    if (tasa === null) throw new ErrorNegocio('El interés debe estar entre 0 y 100 %');
    const plazo = idValido(req.body.plazo_meses);
    if (!plazo || plazo > 360) throw new ErrorNegocio('El plazo debe estar entre 1 y 360 meses');
    const fechaInicio = req.body.fecha_inicio || hoyISO();
    if (!fechaValida(fechaInicio)) throw new ErrorNegocio('La fecha de inicio no es válida');

    // fecha_fin = fecha_inicio + plazo en meses (la calcula PostgreSQL con make_interval)
    const { rows } = await pool.query(
      `INSERT INTO proveedores (usuario_id, entidad, monto, tasa_interes, plazo_meses, fecha_inicio, fecha_fin, notas)
       VALUES ($1, $2, $3, $4, $5, $6::date, ($6::date + make_interval(months => $5))::date, $7)
       RETURNING *`,
      [req.usuario.id, entidad, monto, tasa, plazo, fechaInicio, limpiar(req.body.notas)]
    );
    res.status(201).json({ ok: true, mensaje: 'Proveedor guardado', proveedor: rows[0] });
  } catch (error) {
    responderError(res, error, 'Error al guardar el proveedor');
  }
};

// DELETE /api/proveedores/:id
export const eliminarProveedor = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) throw new ErrorNegocio('Proveedor no válido');
    // El filtro por usuario_id impide borrar fuentes de capital de otra persona
    const { rowCount } = await pool.query('DELETE FROM proveedores WHERE id = $1 AND usuario_id = $2', [id, req.usuario.id]);
    if (rowCount === 0) throw new ErrorNegocio('El proveedor no existe', 404);
    res.json({ ok: true, mensaje: 'Proveedor eliminado' });
  } catch (error) {
    responderError(res, error, 'Error al eliminar el proveedor');
  }
};
