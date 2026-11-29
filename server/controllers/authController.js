import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../db/db.js';

// --- 1. FUNCIÓN DE REGISTRO ---
// POST /api/auth/registro  { nombre, correo, contrasena }
// Crea la cuenta de un prestamista. Responde 201 con el usuario creado (sin la contraseña).
export const registrarUsuario = async (req, res) => {
  try {
    const { nombre, correo, contrasena } = req.body;
    // Los tres campos son obligatorios
    if (!nombre || !correo || !contrasena) {
      return res.status(400).json({ ok: false, mensaje: 'Todos los campos son obligatorios' });
    }
    // El correo es único: si ya hay una cuenta con ese correo, no se crea otra
    const usuarioExiste = await pool.query('SELECT * FROM usuarios WHERE correo = $1', [correo]);
    if (usuarioExiste.rows.length > 0) {
      return res.status(400).json({ ok: false, mensaje: 'El correo ya está registrado' });
    }
    // Se cifra la contraseña con bcrypt (sal de 10 rondas). En la base solo se guarda el hash, nunca la contraseña.
    const salt = await bcrypt.genSalt(10);
    const contrasenaHash = await bcrypt.hash(contrasena, salt);
    // RETURNING devuelve el usuario creado sin el hash, para responderlo al frontend
    const nuevoUsuario = await pool.query(
      'INSERT INTO usuarios (nombre, correo, contrasena_hash) VALUES ($1, $2, $3) RETURNING id, nombre, correo',
      [nombre, correo, contrasenaHash]
    );
    res.status(201).json({
      ok: true,
      mensaje: 'Usuario registrado exitosamente',
      usuario: nuevoUsuario.rows[0]
    });
  // Error inesperado (por ejemplo, sin conexión a la base): 500 sin mostrar detalles internos
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, mensaje: 'Error en el servidor al registrar usuario' });
  }
};

// --- 2. FUNCIÓN DE LOGIN ---
// POST /api/auth/login  { correo, contrasena }
// Verifica las credenciales y entrega un token JWT que el frontend envía en cada petición privada.
export const loginUsuario = async (req, res) => {
  try {
    const { correo, contrasena } = req.body;
    if (!correo || !contrasena) {
      return res.status(400).json({ ok: false, mensaje: 'Correo y contraseña son obligatorios' });
    }
    // Se busca la cuenta por correo
    const resultado = await pool.query('SELECT * FROM usuarios WHERE correo = $1', [correo]);
    // Mismo mensaje si el correo no existe o si la contraseña está mal: así no se revela qué correos tienen cuenta
    if (resultado.rows.length === 0) {
      return res.status(401).json({ ok: false, mensaje: 'Correo o contraseña incorrectos' });
    }
    const usuario = resultado.rows[0];
    // bcrypt.compare cifra la contraseña escrita y la compara con el hash guardado
    const contrasenaValida = await bcrypt.compare(contrasena, usuario.contrasena_hash);
    if (!contrasenaValida) {
      return res.status(401).json({ ok: false, mensaje: 'Correo o contraseña incorrectos' });
    }
    // El token lleva el id y el correo, se firma con JWT_SECRET y vence en 2 horas
    const token = jwt.sign(
      { id: usuario.id, correo: usuario.correo },
      process.env.JWT_SECRET,
      { expiresIn: '2h' }
    );
    // Se responde el token y los datos básicos del usuario (nunca el hash)
    res.json({
      ok: true,
      mensaje: 'Login exitoso',
      token,
      usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, mensaje: 'Error en el servidor al iniciar sesión' });
  }
};