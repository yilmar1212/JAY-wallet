import { Router } from 'express';
import { obtenerEstadisticas, obtenerHistorial, obtenerRecaudo } from '../controllers/reporteController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

const router = Router();

// El middleware va en cada ruta (no con router.use) porque este router se monta en /api
// y no debe exigir token a otras rutas de /api.
router.get('/estadisticas', verificarToken, obtenerEstadisticas);
router.get('/historial', verificarToken, obtenerHistorial);
// Recaudo del día: qué cobrar (cuotas del día y atrasadas) y qué se cobró
router.get('/recaudo', verificarToken, obtenerRecaudo);

export default router;
