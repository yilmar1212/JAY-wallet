import { Router } from 'express';
import { solicitarRecuperacion, restablecerContrasena } from '../controllers/recuperacionController.js';

// Rutas públicas (sin token): la persona no puede iniciar sesión porque olvidó la contraseña
const router = Router();

router.post('/recuperar', solicitarRecuperacion);
router.post('/restablecer', restablecerContrasena);

export default router;
