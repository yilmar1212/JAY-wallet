import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icono from '../components/Icono';
import { Campo, BotonVerClave } from '../components/Comunes';
import AuthLayout from '../components/AuthLayout';
import { API_URL } from '../api';
import { enfocarPrimerError } from '../utils/formato';
import { useT } from '../i18n';

// Formato básico de correo: algo@algo.algo
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Crear cuenta de prestamista
function Registro() {
  const navigate = useNavigate();
  const formRef = useRef(null);
  const errorRef = useRef(null);
  const [valores, setValores] = useState({ nombre: '', correo: '', contrasena: '' });
  const [verClave, setVerClave] = useState(false);
  const [errores, setErrores] = useState({});
  const [mensaje, setMensaje] = useState('');
  const [cargando, setCargando] = useState(false);
  const t = useT();

  useEffect(() => { document.title = `${t('registro.pestana')} · JAY-wallet`; }, [t]);
  useEffect(() => { if (mensaje) errorRef.current?.focus(); }, [mensaje]);

  // Actualiza el campo que cambió y borra su error
  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  // Valida, crea la cuenta en el backend y, si sale bien, lleva al login con un aviso
  const manejarRegistro = async (e) => {
    e.preventDefault();
    setMensaje('');
    const er = {};
    if (!valores.nombre.trim()) er.nombre = t('registro.faltaNombre');
    if (!CORREO.test(valores.correo.trim())) er.correo = t('registro.correoInvalido');
    if (valores.contrasena.length < 8) er.contrasena = t('registro.claveCorta');
    setErrores(er);
    if (enfocarPrimerError(formRef.current, er)) return;

    setCargando(true);
    try {
      // POST /api/auth/registro
      const respuesta = await fetch(`${API_URL}/api/auth/registro`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: valores.nombre.trim(), correo: valores.correo.trim(), contrasena: valores.contrasena }),
      });
      const datos = await respuesta.json();
      if (datos.ok) {
        navigate('/login', { state: { aviso: t('registro.exito') } });
      } else {
        setMensaje(datos.mensaje);
      }
    } catch {
      setMensaje(t('comun.sinConexion'));
    } finally {
      setCargando(false);
    }
  };

  return (
    <AuthLayout>
      <h1>{t('registro.titulo')}</h1>
      <p className="auth-bajada">{t('registro.bajada')}</p>
      {mensaje && (
        <p className="error-general" role="alert" tabIndex={-1} ref={errorRef}>
          <Icono nombre="alerta" /> {mensaje}
        </p>
      )}
      <form ref={formRef} onSubmit={manejarRegistro} className="formulario" noValidate>
        <Campo etiqueta={t('registro.nombre')} name="nombre" autoComplete="name" value={valores.nombre} onChange={cambiar} error={errores.nombre} required />
        <Campo etiqueta={t('registro.correo')} name="correo" type="email" autoComplete="email" value={valores.correo} onChange={cambiar}
          error={errores.correo} placeholder="tu.correo@ejemplo.com" required />
        <Campo className="campo-clave" etiqueta={t('registro.contrasena')} name="contrasena" type={verClave ? 'text' : 'password'} autoComplete="new-password"
            value={valores.contrasena} onChange={cambiar} error={errores.contrasena} ayuda={t('registro.ayudaClave')} required
          accion={<BotonVerClave visible={verClave} onCambiar={() => setVerClave((v) => !v)} />} />
        <div className="auth-acciones">
          <button type="submit" className="btn btn-primario" disabled={cargando}>
            {cargando ? t('registro.creando') : t('registro.crear')}
          </button>
          <Link to="/login" className="btn btn-secundario">{t('registro.yaTengo')}</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export default Registro;
