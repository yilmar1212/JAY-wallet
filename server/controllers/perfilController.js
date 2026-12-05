import pool from '../db/db.js';
import { responderError, ErrorNegocio } from './prestamoController.js';
import { normalizarTelefono } from '../utils/sms.js';

// GET /api/perfil -> datos del prestamista autenticado (sin la contraseña)
export const obtenerPerfil = async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, nombre, correo, telefono FROM usuarios WHERE id = $1', [req.usuario.id]);
    if (rows.length === 0) throw new ErrorNegocio('El usuario no existe', 404);
    res.json({ ok: true, usuario: rows[0] });
  } catch (error) {
    responderError(res, error, 'Error al obtener el perfil');
  }
};

// PUT /api/perfil  { telefono }
// Teléfono para el SMS diario del recaudo. Vacío o null lo quita (deja de recibir SMS).
// Se guarda en formato internacional: 300 123 4567 -> +573001234567
export const actualizarPerfil = async (req, res) => {
  try {
    const { telefono } = req.body;
    let valor = null;
    if (telefono !== undefined && telefono !== null && String(telefono).trim() !== '') {
      valor = normalizarTelefono(telefono);
      if (!valor) throw new ErrorNegocio('El teléfono no es válido. Usa un celular de 10 dígitos o el formato +573001234567');
    }
    const { rows } = await pool.query(
      'UPDATE usuarios SET telefono = $1 WHERE id = $2 RETURNING id, nombre, correo, telefono',
      [valor, req.usuario.id]
    );
    if (rows.length === 0) throw new ErrorNegocio('El usuario no existe', 404);
    res.json({ ok: true, mensaje: valor ? 'Teléfono guardado' : 'Teléfono eliminado', usuario: rows[0] });
  } catch (error) {
    responderError(res, error, 'Error al actualizar el perfil');
  }
};
