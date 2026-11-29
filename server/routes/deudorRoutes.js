import { Router } from 'express';
import {
  crearDeudor, obtenerDeudores, obtenerDeudor, actualizarDeudor, eliminarDeudor,
} from '../controllers/deudorController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

const router = Router();

// Aplicamos el middleware a TODAS las rutas de este archivo
router.use(verificarToken);

// CRUD de deudores: crear, listar, ver uno, editar y eliminar
router.post('/', crearDeudor);
router.get('/', obtenerDeudores);
router.get('/:id', obtenerDeudor);
router.put('/:id', actualizarDeudor);
router.delete('/:id', eliminarDeudor);

export default router;
