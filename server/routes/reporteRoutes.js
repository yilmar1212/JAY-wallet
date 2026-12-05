import { Router } from 'express';
import { obtenerEstadisticas, obtenerHistorial } from '../controllers/reporteController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

const router = Router();

// El middleware va en cada ruta (no con router.use) porque este router se monta en /api
// y no debe exigir token a otras rutas de /api.
router.get('/estadisticas', verificarToken, obtenerEstadisticas);
router.get('/historial', verificarToken, obtenerHistorial);

export default router;
