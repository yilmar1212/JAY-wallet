import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icono from '../components/Icono';
import { Campo } from '../components/Comunes';
import AuthLayout from '../components/AuthLayout';
import { API_URL } from '../api';
import { useT } from '../i18n';

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Paso 1 de la recuperación: la persona escribe su correo y le llega un enlace
function RecuperarContrasena() {
  const t = useT();
  const campoRef = useRef(null);
  const resultadoRef = useRef(null);
  const [correo, setCorreo] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [cargando, setCargando] = useState(false);

  useEffect(() => { document.title = `${t('recuperar.pestana')} · JAY-wallet`; }, [t]);
  useEffect(() => { if (mensaje.texto) resultadoRef.current?.focus(); }, [mensaje]);

  // Valida el correo y pide el enlace al backend. El mensaje de éxito es el mismo exista o no la cuenta.
  const enviar = async (e) => {
    e.preventDefault();
    setMensaje({ tipo: '', texto: '' });
    if (!CORREO.test(correo.trim())) {
      setError(t('registro.correoInvalido'));
      campoRef.current?.querySelector('input')?.focus();
      return;
    }
    setError('');
    setCargando(true);
    try {
      const respuesta = await fetch(`${API_URL}/api/auth/recuperar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: correo.trim() }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      setMensaje(datos.ok
        ? { tipo: 'exito', texto: t('recuperar.enviado') }
        : { tipo: 'error', texto: datos.mensaje || t('comun.sinConexion') });
    } catch {
      setMensaje({ tipo: 'error', texto: t('comun.sinConexion') });
    } finally {
      setCargando(false);
    }
  };

  return (
    <AuthLayout>
      <h1>{t('recuperar.titulo')}</h1>
      <p className="auth-bajada">{t('recuperar.bajada')}</p>

      {mensaje.tipo === 'exito' && (
        <p className="auth-aviso" role="status" tabIndex={-1} ref={resultadoRef}>{mensaje.texto}</p>
      )}
      {mensaje.tipo === 'error' && (
        <p className="error-general" role="alert" tabIndex={-1} ref={resultadoRef}>
          <Icono nombre="alerta" /> {mensaje.texto}
        </p>
      )}

      <form onSubmit={enviar} className="formulario" noValidate>
        <div ref={campoRef}>
          <Campo etiqueta={t('login.correo')} name="correo" type="email" autoComplete="email" value={correo}
            onChange={(e) => { setCorreo(e.target.value); setError(''); }} error={error}
            placeholder="tu.correo@ejemplo.com" required />
        </div>
        <div className="auth-acciones">
          <button type="submit" className="btn btn-primario" disabled={cargando}>
            {cargando ? t('recuperar.enviando') : t('recuperar.enviar')}
          </button>
          <Link to="/login" className="btn btn-secundario">{t('recuperar.volverLogin')}</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export default RecuperarContrasena;
