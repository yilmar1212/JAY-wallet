import { createHash, timingSafeEqual } from 'node:crypto';
import pool from '../db/db.js';
import { consultarRecaudo } from './reporteController.js';
import { textoSMSRecaudo } from '../utils/recaudo.js';
import { enviarSMS } from '../utils/sms.js';
import { fechaColombia } from '../utils/validaciones.js';

// Compara el secreto recibido con CRON_SECRET en tiempo constante (no revela cuántos caracteres coinciden).
// Si CRON_SECRET no está configurado, la ruta queda cerrada.
function secretoValido(recibido) {
  const esperado = process.env.CRON_SECRET;
  if (!esperado || typeof recibido !== 'string' || !recibido) return false;
  const hash = (texto) => createHash('sha256').update(texto).digest();
  return timingSafeEqual(hash(recibido), hash(esperado));
}

// POST /api/cron/recordatorios   (header x-cron-secret: <CRON_SECRET>)
// La llama cada mañana el workflow de GitHub Actions (.github/workflows/recordatorios-sms.yml).
// A cada prestamista con teléfono le envía un SMS con el recaudo del día; si no tiene nada por cobrar, no se envía.
// Si falla el SMS de un prestamista, se sigue con los demás y al final se responde 502 para que el workflow lo marque.
export const enviarRecordatorios = async (req, res) => {
  if (!secretoValido(req.header('x-cron-secret'))) {
    return res.status(401).json({ ok: false, mensaje: 'No autorizado' });
  }
  try {
    const fecha = fechaColombia();
    const { rows: usuarios } = await pool.query('SELECT id, telefono FROM usuarios WHERE telefono IS NOT NULL ORDER BY id');

    const resultado = { enviados: 0, simulados: 0, sin_cobros: 0, errores: 0 };
    // De a uno (no en paralelo): Twilio en modo de prueba limita los envíos por segundo
    for (const usuario of usuarios) {
      try {
        const texto = textoSMSRecaudo(await consultarRecaudo(pool, usuario.id, fecha));
        if (!texto) { resultado.sin_cobros++; continue; }
        const envio = await enviarSMS({ para: usuario.telefono, texto });
        if (envio.enviado) resultado.enviados++;
        else resultado.simulados++;
      } catch (error) {
        resultado.errores++;
        console.error(`SMS de recordatorio al usuario ${usuario.id}:`, error.message);
      }
    }

    res.status(resultado.errores ? 502 : 200).json({ ok: resultado.errores === 0, fecha, usuarios: usuarios.length, ...resultado });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, mensaje: 'Error al enviar los recordatorios' });
  }
};
