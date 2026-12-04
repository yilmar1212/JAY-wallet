import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { enviarRecordatorios } from '../controllers/cronController.js';

// Tareas programadas. No usan token de usuario: se protegen con el header secreto x-cron-secret
// (ver cronController). El límite de intentos frena a quien intente adivinar el secreto.
const router = Router();

const limiteCron = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, mensaje: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' },
});

// POST /api/cron/recordatorios -> SMS diario a cada prestamista con el recaudo del día
router.post('/recordatorios', limiteCron, enviarRecordatorios);

export default router;
