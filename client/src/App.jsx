import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Registro from './pages/Registro';
import RecuperarContrasena from './pages/RecuperarContrasena';
import RestablecerContrasena from './pages/RestablecerContrasena';
import AppLayout from './components/AppLayout';
import { Esqueleto } from './components/Comunes';
import './App.css';

// Rendimiento: las pantallas privadas se descargan solo cuando la persona entra a ellas
// (code splitting). El login y el registro van en el paquete inicial porque son la primera pantalla.
const Principal = lazy(() => import('./pages/Principal'));
const Deudores = lazy(() => import('./pages/Deudores'));
const DeudorDetalle = lazy(() => import('./pages/DeudorDetalle'));
const DeudorForm = lazy(() => import('./pages/DeudorForm'));
const Historial = lazy(() => import('./pages/Historial'));
const Estadistica = lazy(() => import('./pages/Estadistica'));
const Proveedor = lazy(() => import('./pages/Proveedor'));
const Recaudo = lazy(() => import('./pages/Recaudo'));
const Perfil = lazy(() => import('./pages/Perfil'));

const cargando = <div className="contenido"><Esqueleto filas={3} /></div>;
const conCarga = (pantalla) => <Suspense fallback={cargando}>{pantalla}</Suspense>;

function App() {
  return (
    <Routes>
      {/* Pantallas públicas: no necesitan sesión */}
      <Route path="/login" element={<Login />} />
      <Route path="/registro" element={<Registro />} />
      <Route path="/recuperar" element={<RecuperarContrasena />} />
      <Route path="/restablecer" element={<RestablecerContrasena />} />

      {/* Pantallas privadas: AppLayout redirige al login si no hay sesión */}
      <Route element={<AppLayout />}>
        <Route path="/" element={conCarga(<Principal />)} />
        <Route path="/deudores" element={conCarga(<Deudores />)} />
        <Route path="/deudores/nuevo" element={conCarga(<DeudorForm />)} />
        <Route path="/deudores/:id" element={conCarga(<DeudorDetalle />)} />
        <Route path="/deudores/:id/editar" element={conCarga(<DeudorForm />)} />
        <Route path="/historial" element={conCarga(<Historial />)} />
        <Route path="/estadistica" element={conCarga(<Estadistica />)} />
        <Route path="/proveedor" element={conCarga(<Proveedor />)} />
        <Route path="/recaudo" element={conCarga(<Recaudo />)} />
        <Route path="/perfil" element={conCarga(<Perfil />)} />
      </Route>

      {/* Cualquier otra dirección lleva a la pantalla principal */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
