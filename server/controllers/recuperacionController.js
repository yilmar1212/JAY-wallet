// Recuperación de contraseña:
// 1. POST /api/auth/recuperar   { correo }            -> envía un enlace al correo (vence en 30 minutos)
// 2. POST /api/auth/restablecer { token, contrasena } -> guarda la contraseña nueva (el enlace sirve una vez)
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import pool from '../db/db.js';
import { enviarCorreo } from '../utils/correo.js';

const MINUTOS_VALIDEZ = 30;
const MENSAJE_ENVIADO = 'Si el correo está registrado, te enviamos un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// URL del frontend para armar el enlace (la primera de CLIENT_URL, o la de desarrollo)
const urlFrontend = () => (process.env.CLIENT_URL?.split(',')[0] || 'http://localhost:5173').replace(/\/$/, '');

export const solicitarRecuperacion = async (req, res) => {
  const correo = typeof req.body.correo === 'string' ? req.body.correo.trim() : '';
  if (!correo) return res.status(400).json({ ok: false, mensaje: 'Escribe tu correo' });

  try {
    // Sin distinguir mayúsculas: "Ana@Gmail.com" encuentra "ana@gmail.com"
    const { rows } = await pool.query(
      'SELECT id, nombre, correo FROM usuarios WHERE LOWER(correo) = LOWER($1) ORDER BY id LIMIT 1',
      [correo]
    );

    // Seguridad: la respuesta es la misma exista o no el correo, para no revelar quién tiene cuenta
    if (rows.length === 0) return res.json({ ok: true, mensaje: MENSAJE_ENVIADO });
    const usuario = rows[0];

    const token = crypto.randomBytes(32).toString('hex');
    // Un enlace nuevo anula los anteriores que no se hayan usado
    await pool.query(
      'UPDATE recuperaciones_contrasena SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [usuario.id]
    );
    await pool.query(
      `INSERT INTO recuperaciones_contrasena (usuario_id, token_hash, expira_en)
       VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [usuario.id, hashToken(token), MINUTOS_VALIDEZ]
    );

    const enlace = `${urlFrontend()}/restablecer?token=${token}`;
    const nombre = usuario.nombre?.split(' ')[0] || '';
    await enviarCorreo({
      para: usuario.correo,
      asunto: 'Recupera tu contraseña de JAY-wallet',
      texto: `Hola ${nombre}:\n\nPara crear una contraseña nueva abre este enlace (vence en ${MINUTOS_VALIDEZ} minutos):\n${enlace}\n\nSi no lo pediste, ignora este correo: tu contraseña no cambia.`,
      html: `<p>Hola ${nombre.replace(/[<>&"]/g, '')}:</p>
        <p>Para crear una contraseña nueva toca el botón. El enlace vence en ${MINUTOS_VALIDEZ} minutos.</p>
        <p><a href="${enlace}" style="background:#0F766E;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">Crear contraseña nueva</a></p>
        <p>Si no lo pediste, ignora este correo: tu contraseña no cambia.</p>`,
    });

    res.json({ ok: true, mensaje: MENSAJE_ENVIADO });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, mensaje: 'No pudimos enviar el correo. Inténtalo de nuevo en unos minutos.' });
  }
};

export const restablecerContrasena = async (req, res) => {
  const { token, contrasena } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ ok: false, mensaje: 'El enlace no es válido. Pide uno nuevo.' });
  }
  if (typeof contrasena !== 'string' || contrasena.length < 8) {
    return res.status(400).json({ ok: false, mensaje: 'La contraseña debe tener al menos 8 caracteres' });
  }

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    // FOR UPDATE: si el enlace se usa dos veces al mismo tiempo, solo una vez funciona
    const { rows } = await cliente.query(
      `SELECT id, usuario_id FROM recuperaciones_contrasena
       WHERE token_hash = $1 AND usado_en IS NULL AND expira_en > now()
       FOR UPDATE`,
      [hashToken(token)]
    );
    if (rows.length === 0) {
      await cliente.query('ROLLBACK');
      return res.status(400).json({ ok: false, mensaje: 'El enlace venció o ya se usó. Pide uno nuevo.' });
    }

    const salt = await bcrypt.genSalt(10);
    const contrasenaHash = await bcrypt.hash(contrasena, salt);
    await cliente.query('UPDATE usuarios SET contrasena_hash = $1 WHERE id = $2', [contrasenaHash, rows[0].usuario_id]);
    await cliente.query('UPDATE recuperaciones_contrasena SET usado_en = now() WHERE id = $1', [rows[0].id]);
    await cliente.query('COMMIT');

    res.json({ ok: true, mensaje: 'Listo, tu contraseña cambió. Ya puedes iniciar sesión.' });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    console.error(error);
    res.status(500).json({ ok: false, mensaje: 'No pudimos cambiar la contraseña. Inténtalo de nuevo.' });
  } finally {
    cliente.release();
  }
};
