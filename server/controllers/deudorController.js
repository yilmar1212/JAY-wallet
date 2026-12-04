import pool from '../db/db.js';
import { limpiar, idValido, correoValido } from '../utils/validaciones.js';
import { insertarPrestamo, responderError, ErrorNegocio, validarContacto } from './prestamoController.js';

// Lee y valida los datos personales del deudor.
// Nombre, teléfono, documento, dirección y correo son obligatorios al crear y al editar
// (los deudores antiguos que no los tienen deben completarlos la próxima vez que se editen).
function datosDeudor(body) {
  const datos = {
    nombre: limpiar(body.nombre),
    documento: limpiar(body.documento),
    telefono: limpiar(body.telefono),
    direccion: limpiar(body.direccion),
    correo: limpiar(body.correo),
    notas: limpiar(body.notas),
  };
  validarContacto(datos, 'del deudor');
  if (!datos.correo) throw new ErrorNegocio('El correo del deudor es obligatorio');
  if (!correoValido(datos.correo) || datos.correo.length > 255) {
    throw new ErrorNegocio('El correo del deudor no es válido (ejemplo: nombre@dominio.com)');
  }
  return datos;
}

// Traduce errores de la base de datos a mensajes entendibles
function errorDeudor(res, error, mensajeGenerico) {
  // 23505 = violación de UNIQUE: ya existe un deudor con ese documento
  if (error.code === '23505') {
    return res.status(409).json({ ok: false, mensaje: 'Ya tienes un deudor registrado con ese documento' });
  }
  return responderError(res, error, mensajeGenerico);
}

// Resumen de préstamos por deudor. El estado se calcula al consultar (no se guarda):
//   en_mora      -> tiene algún préstamo activo con una cuota vencida sin pagar
//   por_vencer   -> tiene préstamos activos, ninguno vencido
//   pagado       -> tuvo préstamos y ya no tiene ninguno activo
//   sin_prestamo -> todavía no tiene préstamos
const SQL_DEUDORES = `
  SELECT
    d.id, d.nombre, d.documento, d.telefono, d.direccion, d.correo, d.notas, d.creado_en,
    r.prestamos_activos,
    COALESCE(r.saldo_pendiente, 0) AS saldo_pendiente,
    r.ultimo_monto,
    r.proximo_vencimiento,
    ab.ultimo_abono,
    CASE
      WHEN r.en_mora                THEN 'en_mora'
      WHEN r.prestamos_activos > 0  THEN 'por_vencer'
      WHEN r.prestamos_total > 0    THEN 'pagado'
      ELSE 'sin_prestamo'
    END AS estado
  FROM deudores d
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE p.estado = 'activo')::int                  AS prestamos_activos,
      COUNT(*)::int                                                      AS prestamos_total,
      SUM(p.saldo_pendiente) FILTER (WHERE p.estado = 'activo')          AS saldo_pendiente,
      COALESCE(BOOL_OR(p.vencido), false)                                AS en_mora,
      to_char(MIN(p.proximo_vencimiento) FILTER (WHERE p.estado = 'activo'), 'YYYY-MM-DD') AS proximo_vencimiento,
      (ARRAY_AGG(p.monto ORDER BY p.fecha_inicio DESC, p.id DESC))[1]    AS ultimo_monto
    FROM v_prestamos_saldo p
    WHERE p.deudor_id = d.id AND p.estado <> 'anulado'
  ) r ON true
  LEFT JOIN LATERAL (
    SELECT to_char(MAX(a.fecha), 'YYYY-MM-DD') AS ultimo_abono
    FROM abonos a
    JOIN prestamos p ON p.id = a.prestamo_id
    WHERE p.deudor_id = d.id AND p.estado <> 'anulado'
  ) ab ON true
  WHERE d.usuario_id = $1`;

// POST /api/deudores
// Crea el deudor y, si viene "prestamo" en el cuerpo, también su préstamo (todo o nada).
export const crearDeudor = async (req, res) => {
  const cliente = await pool.connect();
  try {
    const usuarioId = req.usuario.id;
    const d = datosDeudor(req.body);

    // Transacción: si el préstamo falla (por ejemplo, fechas inválidas), tampoco se guarda el deudor
    await cliente.query('BEGIN');
    const nuevoDeudor = await cliente.query(
      `INSERT INTO deudores (usuario_id, nombre, documento, telefono, direccion, correo, notas)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [usuarioId, d.nombre, d.documento, d.telefono, d.direccion, d.correo, d.notas]
    );
    const deudor = nuevoDeudor.rows[0];

    let prestamo = null;
    if (req.body.prestamo) {
      prestamo = await insertarPrestamo(cliente, usuarioId, deudor.id, req.body.prestamo);
    }
    await cliente.query('COMMIT');

    res.status(201).json({
      ok: true,
      mensaje: prestamo ? 'Deudor y préstamo registrados' : 'Deudor creado exitosamente',
      deudor,
      prestamo,
    });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    errorDeudor(res, error, 'Error al crear el deudor');
  } finally {
    cliente.release();
  }
};

// GET /api/deudores  -> todos los deudores del usuario con su resumen
export const obtenerDeudores = async (req, res) => {
  try {
    const resultado = await pool.query(`${SQL_DEUDORES} ORDER BY d.creado_en DESC`, [req.usuario.id]);
    res.json({ ok: true, deudores: resultado.rows });
  } catch (error) {
    responderError(res, error, 'Error al obtener los deudores');
  }
};

// GET /api/deudores/:id  -> datos del deudor, sus préstamos (con saldo) y los abonos de cada uno
export const obtenerDeudor = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const id = idValido(req.params.id);
    if (!id) throw new ErrorNegocio('Deudor no válido');

    const deudor = await pool.query(`${SQL_DEUDORES} AND d.id = $2`, [usuarioId, id]);
    if (deudor.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    const prestamos = await pool.query(
      `SELECT p.id, p.monto, p.tasa_interes, p.fecha_inicio, p.fecha_vencimiento, p.estado, p.notas,
              p.total_abonado, p.saldo_pendiente, p.vencido,
              p.tipo_cuota, p.frecuencia, p.numero_cuotas, p.total_a_pagar, p.saldo_capital,
              p.proximo_vencimiento, p.cuotas_vencidas, p.ganancia_esperada, p.ganancia_cobrada,
              p.codeudor_id, c.nombre AS codeudor_nombre
       FROM v_prestamos_saldo p
       LEFT JOIN deudores c ON c.id = p.codeudor_id
       WHERE p.deudor_id = $1 AND p.usuario_id = $2
       ORDER BY (p.estado = 'activo') DESC, p.fecha_inicio DESC, p.id DESC`,
      [id, usuarioId]
    );

    // Se traen todos los abonos de una vez y abajo se reparten por préstamo (evita una consulta por cada préstamo)
    const abonos = await pool.query(
      `SELECT a.id, a.prestamo_id, a.monto, a.fecha, a.nota
       FROM abonos a
       JOIN prestamos p ON p.id = a.prestamo_id
       WHERE p.deudor_id = $1 AND p.usuario_id = $2
       ORDER BY a.fecha DESC, a.id DESC`,
      [id, usuarioId]
    );

    res.json({
      ok: true,
      deudor: deudor.rows[0],
      prestamos: prestamos.rows.map((p) => ({
        ...p,
        abonos: abonos.rows.filter((a) => a.prestamo_id === p.id),
      })),
    });
  } catch (error) {
    responderError(res, error, 'Error al obtener el deudor');
  }
};

// PUT /api/deudores/:id  -> actualiza los datos personales
export const actualizarDeudor = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) throw new ErrorNegocio('Deudor no válido');
    const d = datosDeudor(req.body);

    const resultado = await pool.query(
      `UPDATE deudores
       SET nombre = $1, documento = $2, telefono = $3, direccion = $4, correo = $5, notas = $6
       WHERE id = $7 AND usuario_id = $8
       RETURNING *`,
      [d.nombre, d.documento, d.telefono, d.direccion, d.correo, d.notas, id, req.usuario.id]
    );
    if (resultado.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    res.json({ ok: true, mensaje: 'Deudor actualizado', deudor: resultado.rows[0] });
  } catch (error) {
    errorDeudor(res, error, 'Error al actualizar el deudor');
  }
};

// DELETE /api/deudores/:id  -> solo si no tiene préstamos y no es codeudor de un préstamo activo
export const eliminarDeudor = async (req, res) => {
  try {
    const id = idValido(req.params.id);
    if (!id) throw new ErrorNegocio('Deudor no válido');
    const usuarioId = req.usuario.id;

    // Solo se puede eliminar un deudor propio
    const existe = await pool.query('SELECT 1 FROM deudores WHERE id = $1 AND usuario_id = $2', [id, usuarioId]);
    if (existe.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    // Con préstamos propios (de cualquier estado) no se borra: se perdería el historial de esos préstamos
    const comoDeudor = await pool.query('SELECT 1 FROM prestamos WHERE deudor_id = $1 AND usuario_id = $2 LIMIT 1', [id, usuarioId]);
    if (comoDeudor.rowCount > 0) throw new ErrorNegocio('No se puede eliminar: este deudor tiene préstamos registrados', 409);

    // Si respalda un préstamo activo, ese préstamo se quedaría sin codeudor.
    // (En préstamos pagados o anulados sí se permite: la base deja el codeudor en blanco, ON DELETE SET NULL.)
    const comoCodeudor = await pool.query(
      "SELECT 1 FROM prestamos WHERE codeudor_id = $1 AND usuario_id = $2 AND estado = 'activo' LIMIT 1",
      [id, usuarioId]
    );
    if (comoCodeudor.rowCount > 0) throw new ErrorNegocio('No se puede eliminar: es codeudor de un préstamo activo', 409);

    const resultado = await pool.query('DELETE FROM deudores WHERE id = $1 AND usuario_id = $2 RETURNING id', [id, usuarioId]);
    if (resultado.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    res.json({ ok: true, mensaje: 'Deudor eliminado' });
  } catch (error) {
    // 23503 = se le registró un préstamo justo entre la revisión y el borrado (la base lo impide igual)
    if (error.code === '23503') {
      return res.status(409).json({ ok: false, mensaje: 'No se puede eliminar: este deudor tiene préstamos registrados' });
    }
    responderError(res, error, 'Error al eliminar el deudor');
  }
};
