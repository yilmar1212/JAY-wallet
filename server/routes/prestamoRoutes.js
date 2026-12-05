import { Router } from 'express';
import { crearPrestamo, registrarAbono, obtenerCuotas, simularCuotas } from '../controllers/prestamoController.js';
import { cambiarPlan, editarPrestamo } from '../controllers/planController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

// Préstamos, cuotas y abonos. Todas las rutas piden token (router.use).
const router = Router();
router.use(verificarToken);

// POST /api/prestamos -> nuevo préstamo (con plan de cuotas o pago único) para un deudor existente
router.post('/', crearPrestamo);
// POST /api/prestamos/simular-cuotas -> calcula el plan de cuotas sin guardar nada
router.post('/simular-cuotas', simularCuotas);
// GET /api/prestamos/:id/cuotas -> cuotas del préstamo con su estado (pendiente, parcial, pagada, vencida)
router.get('/:id/cuotas', obtenerCuotas);
// POST /api/prestamos/:id/abonos -> registrar un abono, repartido entre las cuotas (aplica la regla de negocio 1)
router.post('/:id/abonos', registrarAbono);
// PUT /api/prestamos/:id/plan -> cambiar el plan de pago de un préstamo activo (conserva las cuotas pagadas)
router.put('/:id/plan', cambiarPlan);
// PUT /api/prestamos/:id -> corregir monto, interés, fecha, codeudor y plan de un préstamo sin abonos
router.put('/:id', editarPrestamo);

export default router;
