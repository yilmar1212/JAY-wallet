import pool from '../db/db.js';

// GET /api/prueba (protegida). Ruta de diagnóstico del Sprint 0: confirma que el backend lee la base
// de datos y que el middleware de token funciona. Devuelve cuántos usuarios hay registrados.
export const probarBaseDeDatos = async (req, res) => {
  try {
    // Hacemos una consulta simple para ver si la tabla 'usuarios' existe
    const resultado = await pool.query('SELECT COUNT(*) FROM usuarios');
    const cantidad = resultado.rows[0].count;
    
    res.json({
      ok: true,
      mensaje: '¡El backend está leyendo la base de datos!',
      usuariosRegistrados: cantidad
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al consultar la base de datos',
      error: error.message
    });
  }
};