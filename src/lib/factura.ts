/**
 * Lógica pura de la página de factura: catálogos del SAT, validación (igual que la app y la
 * Cloud Function guardarDatosFiscales) y la llamada a las functions callables sin SDK.
 */

export interface DatosFiscales {
  rfc: string;
  name: string;
  zipCode: string;
  regime: string;
  cfdiUse: string;
  email: string;
}

export type Errores = Partial<Record<keyof DatosFiscales, string>>;

/** Régimen: [clave, nombre, persona física, persona moral]. Mismo catálogo que SatCatalog.kt. */
export const REGIMENES: ReadonlyArray<readonly [string, string, boolean, boolean]> = [
  ["601", "General de Ley Personas Morales", false, true],
  ["603", "Personas Morales con Fines no Lucrativos", false, true],
  ["605", "Sueldos y Salarios", true, false],
  ["606", "Arrendamiento", true, false],
  ["607", "Enajenación o Adquisición de Bienes", true, false],
  ["608", "Demás ingresos", true, false],
  ["611", "Ingresos por Dividendos", true, false],
  ["612", "Actividades Empresariales y Profesionales", true, false],
  ["614", "Ingresos por intereses", true, false],
  ["616", "Sin obligaciones fiscales", true, false],
  ["620", "Sociedades Cooperativas de Producción", false, true],
  ["621", "Incorporación Fiscal", true, false],
  ["622", "Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras", false, true],
  ["623", "Opcional para Grupos de Sociedades", false, true],
  ["624", "Coordinados", false, true],
  ["625", "Plataformas Tecnológicas", true, false],
  ["626", "Régimen Simplificado de Confianza (RESICO)", true, true],
];

export const USOS: ReadonlyArray<readonly [string, string]> = [
  ["G03", "Gastos en general"],
  ["G01", "Adquisición de mercancías"],
  ["S01", "Sin efectos fiscales"],
];

const REGIMENES_NEGOCIO = new Set(["601", "603", "606", "612", "620", "621", "622", "623", "624", "625", "626"]);
const RFC_MORAL = /^[A-ZÑ&]{3}\d{6}[A-Z\d]{3}$/;
const RFC_FISICA = /^[A-ZÑ&]{4}\d{6}[A-Z\d]{3}$/;

export const limpiarRfc = (v: string): string => v.toUpperCase().replace(/[^A-ZÑ&0-9]/g, "").slice(0, 13);

/** Regímenes posibles según el largo del RFC (12 = empresa, 13 = persona). */
export function regimenesPara(rfc: string) {
  if (rfc.length === 12) return REGIMENES.filter((r) => r[3]);
  if (rfc.length === 13) return REGIMENES.filter((r) => r[2]);
  return REGIMENES;
}

export const usosPara = (regimen: string) =>
  !regimen || REGIMENES_NEGOCIO.has(regimen) ? USOS : USOS.filter((u) => u[0] === "S01");

export function validar(d: DatosFiscales): Errores {
  const e: Errores = {};
  const moral = RFC_MORAL.test(d.rfc);
  const fisica = RFC_FISICA.test(d.rfc);
  if (!moral && !fisica) e.rfc = "Son 12 caracteres (empresa) o 13 (persona)";
  if (!d.name.trim()) e.name = "Escríbelo como aparece en tu constancia";
  if (!/^\d{5}$/.test(d.zipCode)) e.zipCode = "5 dígitos";
  const r = REGIMENES.find((x) => x[0] === d.regime);
  if (!r) e.regime = "Elige tu régimen";
  else if (moral && !r[3]) e.regime = "Ese régimen es de persona física";
  else if (fisica && !r[2]) e.regime = "Ese régimen es de empresa";
  if (!usosPara(d.regime).some((u) => u[0] === d.cfdiUse)) e.cfdiUse = "Con ese régimen el uso es S01";
  if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) e.email = "Correo no válido";
  return e;
}

export class ErrorFunction extends Error {
  constructor(message: string, readonly status: string, readonly details?: unknown) {
    super(message);
  }
}

/** Llama una function callable (protocolo https de Firebase) con fetch, sin el SDK. */
export async function llamar<T>(proyecto: string, nombre: string, data: unknown): Promise<T> {
  const res = await fetch(`https://us-central1-${proyecto}.cloudfunctions.net/${nombre}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  const json = (await res.json().catch(() => ({}))) as { result?: T; error?: { message?: string; status?: string; details?: unknown } };
  if (!res.ok || json.error) {
    throw new ErrorFunction(json.error?.message || "Sin conexión", json.error?.status || "UNAVAILABLE", json.error?.details);
  }
  return json.result as T;
}
