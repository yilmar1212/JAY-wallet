import { Router } from 'express';
import { crearPrestamo, registrarAbono } from '../controllers/prestamoController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

// Préstamos y abonos. Todas las rutas piden token (router.use).
const router = Router();
router.use(verificarToken);

// POST /api/prestamos -> nuevo préstamo para un deudor existente (aplica la regla de negocio 2)
router.post('/', crearPrestamo);
// POST /api/prestamos/:id/abonos -> registrar un abono (aplica la regla de negocio 1)
router.post('/:id/abonos', registrarAbono);

export default router;
