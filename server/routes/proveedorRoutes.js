import { Router } from 'express';
import { obtenerProveedores, crearProveedor, eliminarProveedor } from '../controllers/proveedorController.js';
import { verificarToken } from '../middleware/authMiddleware.js';

// Fuentes de capital del prestamista (pantalla Proveedor). Todas las rutas piden token.
const router = Router();
router.use(verificarToken);

// GET listar · POST crear · DELETE /:id eliminar
router.get('/', obtenerProveedores);
router.post('/', crearProveedor);
router.delete('/:id', eliminarProveedor);

export default router;
