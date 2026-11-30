// Envío de correos (recuperación de contraseña). Hay dos formas de enviar, según las variables de entorno:
//
// 1. Brevo por HTTPS (producción en Render). Render bloquea en el plan gratis la salida a los puertos
//    SMTP (25, 465 y 587), así que ahí el correo sale por la API HTTP de Brevo (puerto 443).
//      BREVO_API_KEY=<clave de la API de Brevo>
//      CORREO_REMITENTE=tu.correo@gmail.com   (debe estar verificado como remitente en Brevo)
//      CORREO_REMITENTE_NOMBRE=JAY-wallet     (opcional)
//
// 2. SMTP con nodemailer (local). Con Gmail:
//      SMTP_HOST=smtp.gmail.com  SMTP_PORT=465  SMTP_USER=tu.correo@gmail.com
//      SMTP_PASS=<contraseña de aplicación de 16 letras, no la contraseña normal>
//
// Si existe BREVO_API_KEY se usa Brevo; si no, SMTP. Si no hay ninguno y no estamos en producción,
// el correo se imprime en la consola del servidor para poder probar en local.
import nodemailer from 'nodemailer';

const URL_BREVO = 'https://api.brevo.com/v3/smtp/email';
const ESPERA_MAXIMA_MS = 10000;

let transporte = null;

const brevoConfigurado = () => Boolean(process.env.BREVO_API_KEY);
const smtpConfigurado = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function obtenerTransporte() {
  if (!transporte) {
    const puerto = Number(process.env.SMTP_PORT) || 465;
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: puerto,
      secure: puerto === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporte;
}

// Envía con la API transaccional de Brevo usando fetch nativo de Node (sin librerías extra)
async function enviarConBrevo({ para, asunto, texto, html }) {
  const remitente = process.env.CORREO_REMITENTE;
  if (!remitente) throw new Error('Falta CORREO_REMITENTE para enviar con Brevo');

  const respuesta = await fetch(URL_BREVO, {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: process.env.CORREO_REMITENTE_NOMBRE || 'JAY-wallet', email: remitente },
      to: [{ email: para }],
      subject: asunto,
      textContent: texto,
      ...(html ? { htmlContent: html } : {}),
    }),
    // Si Brevo no responde a tiempo, se corta para no dejar la petición colgada
    signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
  });

  if (!respuesta.ok) {
    // Se registra el motivo (sin la clave) para poder revisarlo en los logs de Render
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`Brevo respondió ${respuesta.status}: ${detalle.slice(0, 300)}`);
  }
}

export async function enviarCorreo({ para, asunto, texto, html }) {
  if (brevoConfigurado()) {
    await enviarConBrevo({ para, asunto, texto, html });
    return;
  }
  if (!smtpConfigurado()) {
    if (process.env.NODE_ENV === 'production') throw new Error('Correo no configurado (falta BREVO_API_KEY o SMTP_*)');
    if (process.env.NODE_ENV !== 'test') {
      console.log(`\n📧 [correo de prueba, correo no configurado]\nPara: ${para}\nAsunto: ${asunto}\n\n${texto}\n`);
    }
    return;
  }
  await obtenerTransporte().sendMail({
    from: process.env.MAIL_FROM || `JAY-wallet <${process.env.SMTP_USER}>`,
    to: para,
    subject: asunto,
    text: texto,
    html,
  });
}
