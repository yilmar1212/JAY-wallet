// Envío de correos (recuperación de contraseña).
// Se configura con variables de entorno SMTP_*. Con Gmail:
//   SMTP_HOST=smtp.gmail.com  SMTP_PORT=465  SMTP_USER=tu.correo@gmail.com
//   SMTP_PASS=<contraseña de aplicación de 16 letras, no la contraseña normal>
// Si no hay SMTP configurado y no estamos en producción, el correo se imprime en la consola
// del servidor para poder probar en local.
import nodemailer from 'nodemailer';

let transporte = null;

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

export async function enviarCorreo({ para, asunto, texto, html }) {
  if (!smtpConfigurado()) {
    if (process.env.NODE_ENV === 'production') throw new Error('SMTP no configurado');
    if (process.env.NODE_ENV !== 'test') {
      console.log(`\n📧 [correo de prueba, SMTP no configurado]\nPara: ${para}\nAsunto: ${asunto}\n\n${texto}\n`);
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
