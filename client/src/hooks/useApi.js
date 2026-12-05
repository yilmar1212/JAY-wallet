import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cerrarSesion, pedir } from '../api';
import { traducir } from '../i18n';

// Igual que pedir(), pero si la sesión venció (401) cierra sesión y lleva al login.
export function useApi() {
  const navigate = useNavigate();
  return useCallback(async (ruta, opciones) => {
    try {
      return await pedir(ruta, opciones);
    } catch (err) {
      if (err.status === 401) {
        cerrarSesion();
        navigate('/login', { replace: true, state: { aviso: traducir('login.sesionVencida') } });
        err.silencioso = true;
      }
      throw err;
    }
  }, [navigate]);
}

// Carga datos de una ruta GET y expone { datos, cargando, error, recargar }.
// Con ruta null no pide nada (sirve para consultas que solo a veces hacen falta).
export function useDatos(ruta) {
  const api = useApi();
  const [estado, setEstado] = useState({ datos: null, cargando: true, error: '' });
  const [version, setVersion] = useState(0);

  // 'vigente' evita guardar la respuesta si la persona ya cambió de pantalla antes de que llegara
  useEffect(() => {
    if (!ruta) return undefined;
    let vigente = true;
    api(ruta)
      .then((datos) => vigente && setEstado({ datos, cargando: false, error: '' }))
      .catch((err) => vigente && !err.silencioso && setEstado({ datos: null, cargando: false, error: err.message }));
    return () => { vigente = false; };
  }, [api, ruta, version]);

  // recargar() vuelve a pedir los datos; con { silencioso: true } no muestra el esqueleto de carga
  const recargar = useCallback(({ silencioso = false } = {}) => {
    if (!silencioso) setEstado((e) => ({ ...e, cargando: true, error: '' }));
    setVersion((v) => v + 1);
  }, []);

  if (!ruta) return { datos: null, cargando: false, error: '', recargar };
  return { ...estado, recargar };
}
