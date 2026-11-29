import { Router } from 'express';
import { registrarUsuario, loginUsuario } from '../controllers/authController.js'; // <-- Agregamos loginUsuario

// Rutas públicas de autenticación (no piden token). Se montan en /api/auth en server.js
const router = Router();

// POST /api/auth/registro -> crear cuenta
router.post('/registro', registrarUsuario);
// POST /api/auth/login -> iniciar sesión y recibir el token
router.post('/login', loginUsuario); // <-- NUEVA RUTA

export default router;