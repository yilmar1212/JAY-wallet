import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icono from '../components/Icono';
import { Campo, BotonVerClave } from '../components/Comunes';
import AuthLayout from '../components/AuthLayout';
import { API_URL } from '../api';
import { enfocarPrimerError } from '../utils/formato';
import { useT } from '../i18n';

// Paso 2 de la recuperación: se abre desde el enlace del correo (/restablecer?token=...)
function RestablecerContrasena() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // El token viene en el enlace del correo: /restablecer?token=...
  const token = params.get('token') || '';
  const formRef = useRef(null);
  const errorRef = useRef(null);
  const [valores, setValores] = useState({ contrasena: '', confirmar: '' });
  const [verClave, setVerClave] = useState(false);
  const [errores, setErrores] = useState({});
  const [mensaje, setMensaje] = useState('');
  const [cargando, setCargando] = useState(false);

  useEffect(() => { document.title = `${t('restablecer.pestana')} · JAY-wallet`; }, [t]);
  useEffect(() => { if (mensaje) errorRef.current?.focus(); }, [mensaje]);

  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  // Valida que la contraseña tenga 8 o más caracteres y que las dos coincidan, y la envía con el token
  const guardar = async (e) => {
    e.preventDefault();
    setMensaje('');
    const er = {};
    if (valores.contrasena.length < 8) er.contrasena = t('registro.claveCorta');
    else if (valores.confirmar !== valores.contrasena) er.confirmar = t('restablecer.noCoinciden');
    setErrores(er);
    if (enfocarPrimerError(formRef.current, er)) return;

    setCargando(true);
    try {
      const respuesta = await fetch(`${API_URL}/api/auth/restablecer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, contrasena: valores.contrasena }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (datos.ok) navigate('/login', { replace: true, state: { aviso: t('restablecer.exito') } });
      else setMensaje(datos.mensaje || t('comun.sinConexion'));
    } catch {
      setMensaje(t('comun.sinConexion'));
    } finally {
      setCargando(false);
    }
  };

  // Sin token en la dirección no hay nada que restablecer: se ofrece pedir otro enlace
  if (!token) {
    return (
      <AuthLayout>
        <h1>{t('restablecer.titulo')}</h1>
        <p className="error-general" role="alert"><Icono nombre="alerta" /> {t('restablecer.sinToken')}</p>
        <div className="auth-acciones">
          <Link to="/recuperar" className="btn btn-primario">{t('restablecer.pedirOtro')}</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1>{t('restablecer.titulo')}</h1>
      <p className="auth-bajada">{t('restablecer.bajada')}</p>

      {mensaje && (
        <p className="error-general" role="alert" tabIndex={-1} ref={errorRef}>
          <Icono nombre="alerta" /> {mensaje}{' '}
          <Link to="/recuperar">{t('restablecer.pedirOtro')}</Link>
        </p>
      )}

      <form ref={formRef} onSubmit={guardar} className="formulario" noValidate>
        <Campo className="campo-clave" etiqueta={t('restablecer.nueva')} name="contrasena" type={verClave ? 'text' : 'password'}
            autoComplete="new-password" value={valores.contrasena} onChange={cambiar}
            error={errores.contrasena} ayuda={t('registro.ayudaClave')} required
          accion={<BotonVerClave visible={verClave} onCambiar={() => setVerClave((v) => !v)} />} />
        <Campo etiqueta={t('restablecer.confirmar')} name="confirmar" type={verClave ? 'text' : 'password'}
          autoComplete="new-password" value={valores.confirmar} onChange={cambiar} error={errores.confirmar} required />
        <div className="auth-acciones">
          <button type="submit" className="btn btn-primario" disabled={cargando}>
            {cargando ? t('restablecer.guardando') : t('restablecer.guardar')}
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}

export default RestablecerContrasena;
