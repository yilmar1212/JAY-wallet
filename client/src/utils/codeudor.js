// Codeudor obligatorio en todo préstamo nuevo: se elige uno ya registrado o se registra uno nuevo.
// Mismas reglas que el backend (prestamoController.resolverCodeudor).
import { telefonoValido } from './formato';

export const CODEUDOR_VACIO = {
  codeudor_modo: 'existente', // 'existente' | 'nuevo'
  codeudor_id: '',
  cod_nombre: '',
  cod_telefono: '',
  cod_direccion: '',
  cod_documento: '',
};

// Si no hay otras personas registradas, la única opción es registrar un codeudor nuevo
export const modoCodeudor = (v, candidatos) => (candidatos.length ? v.codeudor_modo : 'nuevo');

// Un codeudor registrado sirve solo si tiene teléfono y dirección
export const codeudorIncompleto = (c) => !c?.telefono?.trim() || !c?.direccion?.trim();

export const codeudorElegido = (v, candidatos) => candidatos.find((c) => String(c.id) === String(v.codeudor_id));

export function erroresCodeudor(v, candidatos, t) {
  const er = {};
  if (modoCodeudor(v, candidatos) === 'existente') {
    const elegido = codeudorElegido(v, candidatos);
    if (!elegido) er.codeudor_id = t('cod.errElegir');
    else if (codeudorIncompleto(elegido)) er.codeudor_id = t('cod.errSinDatos');
    return er;
  }
  if (!v.cod_nombre.trim()) er.cod_nombre = t('cod.errNombre');
  if (!v.cod_telefono.trim()) er.cod_telefono = t('cod.errTelefono');
  else if (!telefonoValido(v.cod_telefono)) er.cod_telefono = t('form.errTelefono');
  if (!v.cod_documento.trim()) er.cod_documento = t('cod.errDocumento');
  if (!v.cod_direccion.trim()) er.cod_direccion = t('cod.errDireccion');
  return er;
}

// Campos del codeudor para el cuerpo del préstamo: codeudor_id o codeudor_nuevo
export function datosCodeudor(v, candidatos) {
  if (modoCodeudor(v, candidatos) === 'existente') return { codeudor_id: Number(v.codeudor_id) };
  return {
    codeudor_nuevo: {
      nombre: v.cod_nombre.trim(),
      telefono: v.cod_telefono.trim(),
      direccion: v.cod_direccion.trim(),
      documento: v.cod_documento.trim(),
    },
  };
}
