import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Icono from '../components/Icono';
import { Campo, BotonVerClave } from '../components/Comunes';
import AuthLayout from '../components/AuthLayout';
import { API_URL, obtenerToken } from '../api';
import { enfocarPrimerError } from '../utils/formato';
import { useT } from '../i18n';

// Pantalla 1 · Login
function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const formRef = useRef(null);
  const errorRef = useRef(null);
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [errores, setErrores] = useState({});
  const [mensaje, setMensaje] = useState('');
  const [cargando, setCargando] = useState(false);
  // Mensaje que llega desde otra pantalla (cuenta creada, sesión vencida, contraseña cambiada)
  const aviso = location.state?.aviso;
  const t = useT();

  useEffect(() => { document.title = `${t('login.pestana')} · JAY-wallet`; }, [t]);
  // Si hay un error, el foco va al mensaje para que el lector de pantalla lo lea de inmediato
  useEffect(() => { if (mensaje) errorRef.current?.focus(); }, [mensaje]);

  // Si ya hay sesión, no tiene sentido mostrar el login
  if (obtenerToken()) return <Navigate to="/" replace />;

  // Envío del formulario: valida en el navegador, llama al backend y guarda la sesión
  const manejarLogin = async (e) => {
    e.preventDefault();
    setMensaje('');
    // Validación antes de enviar: campos vacíos
    const er = {};
    if (!correo.trim()) er.correo = t('login.faltaCorreo');
    if (!contrasena) er.contrasena = t('login.faltaClave');
    setErrores(er);
    if (enfocarPrimerError(formRef.current, er)) return;

    setCargando(true);
    try {
      // POST /api/auth/login (fetch directo: todavía no hay token)
      const respuesta = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: correo.trim(), contrasena }),
      });
      const datos = await respuesta.json();
      if (datos.ok) {
        // Guardamos el token en el navegador (localStorage) y entramos
        localStorage.setItem('token_jaywallet', datos.token);
        localStorage.setItem('usuario_jaywallet', JSON.stringify(datos.usuario));
        navigate('/', { replace: true });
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
      <h1>{t('login.titulo')}</h1>
      <p className="auth-bajada">{t('login.bajada')}</p>

      {aviso && !mensaje && <p className="auth-aviso" role="status">{aviso}</p>}
      {mensaje && (
        <p className="error-general" role="alert" tabIndex={-1} ref={errorRef}>
          <Icono nombre="alerta" /> {mensaje}
        </p>
      )}

      {/* noValidate: se usan mensajes de error propios en vez de los del navegador */}
      <form ref={formRef} onSubmit={manejarLogin} className="formulario" noValidate>
        <Campo etiqueta={t('login.correo')} name="correo" type="email" autoComplete="email" value={correo}
          onChange={(e) => setCorreo(e.target.value)} error={errores.correo} placeholder="tu.correo@ejemplo.com" required />
        <Campo className="campo-clave" etiqueta={t('login.contrasena')} name="contrasena" type={verClave ? 'text' : 'password'} autoComplete="current-password"
            value={contrasena} onChange={(e) => setContrasena(e.target.value)} error={errores.contrasena} required
          accion={<BotonVerClave visible={verClave} onCambiar={() => setVerClave((v) => !v)} />} />
        <p className="olvide-clave"><Link to="/recuperar">{t('login.olvide')}</Link></p>
        <div className="auth-acciones">
          <button type="submit" className="btn btn-primario" disabled={cargando}>
            {cargando ? t('login.entrando') : t('login.entrar')}
          </button>
          <Link to="/registro" className="btn btn-secundario">{t('login.crearCuenta')}</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export default Login;
