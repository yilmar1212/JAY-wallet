import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { probarConexion } from './db/db.js';
import pruebaRoutes from './routes/pruebaRoutes.js';
import authRoutes from './routes/authRoutes.js';
import deudorRoutes from './routes/deudorRoutes.js';
import prestamoRoutes from './routes/prestamoRoutes.js';
import proveedorRoutes from './routes/proveedorRoutes.js';
import reporteRoutes from './routes/reporteRoutes.js';
import tasaRoutes from './routes/tasaRoutes.js';
import recuperacionRoutes from './routes/recuperacionRoutes.js';
import perfilRoutes from './routes/perfilRoutes.js';
import cronRoutes from './routes/cronRoutes.js';

dotenv.config({ path: './.env' });

const app = express();
const PORT = process.env.PORT || 3000;

// Seguridad: cabeceras HTTP seguras (evita clickjacking, sniffing de tipos, etc.)
app.use(helmet());
// En producción solo se aceptan peticiones del frontend desplegado (CLIENT_URL)
app.use(cors(process.env.CLIENT_URL ? { origin: process.env.CLIENT_URL.split(',') } : undefined));
app.use(express.json({ limit: '100kb' }));

// Seguridad: máximo 20 intentos de login/registro cada 15 minutos por IP (frena ataques de fuerza bruta)
const limiteAuth = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, mensaje: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' },
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'jay-wallet-api' });
});

app.use('/api/prueba', pruebaRoutes);
app.use('/api/auth', limiteAuth, authRoutes);
app.use('/api/auth', recuperacionRoutes); // recuperar contraseña (el límite de intentos ya se aplicó arriba)
app.use('/api/deudores', deudorRoutes);
app.use('/api/prestamos', prestamoRoutes);
app.use('/api/proveedores', proveedorRoutes);
app.use('/api/tasas', tasaRoutes); // API externa: tasas de cambio
app.use('/api/perfil', perfilRoutes); // teléfono del prestamista para el SMS diario
app.use('/api/cron', cronRoutes); // tareas programadas (GitHub Actions), protegidas con CRON_SECRET
app.use('/api', reporteRoutes); // /api/estadisticas, /api/historial y /api/recaudo

// En las pruebas automatizadas (Jest) no se enciende el servidor: Supertest usa la app directamente
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, async () => {
    console.log(`API escuchando en http://localhost:${PORT}`);
    await probarConexion();
  });
}

export default app;
