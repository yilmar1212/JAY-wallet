import { Router } from 'express';
import { obtenerTasas } from '../controllers/tasaController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

// API externa de tasas de cambio. Pide token para que solo la usen personas con sesión.
const router = Router();
router.use(verificarToken);

// GET /api/tasas -> pesos colombianos por 1 USD y 1 EUR
router.get('/', obtenerTasas);

export default router;
