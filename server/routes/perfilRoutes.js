import { Router } from 'express';
import { obtenerPerfil, actualizarPerfil } from '../controllers/perfilController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

// Perfil del prestamista autenticado. Todas las rutas piden token.
const router = Router();
router.use(verificarToken);

// GET /api/perfil -> nombre, correo y teléfono
router.get('/', obtenerPerfil);
// PUT /api/perfil -> guardar o quitar el teléfono para el SMS diario del recaudo
router.put('/', actualizarPerfil);

export default router;
