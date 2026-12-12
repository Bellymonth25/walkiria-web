/**
 * Zonas de envío a domicilio de la app (`config/envios.zonas` en Firestore): costo y alcaldías de
 * cada una. La app elige sola la zona de un pedido por la alcaldía de la dirección; una dirección
 * que no cae en ninguna sale como "no disponible, consultar". Aquí vive la lógica pura del panel.
 */
export interface ZonaEnvioAdmin {
  nombre: string;
  costo: number;
  alcaldias: string[];
  /** Colonias que van en esta zona aunque su alcaldía sea de otra (Santa Fe está en Álvaro Obregón). */
  colonias: string[];
}

/** Las mismas zonas que trae la app si `config/envios` no existe (ShippingZones.DEFAULT_ZONES). */
export const ZONAS_DE_SIEMPRE: readonly ZonaEnvioAdmin[] = [
  { nombre: "Sur", costo: 100, alcaldias: ["Tlalpan", "Coyoacán", "Xochimilco", "Magdalena Contreras", "La Magdalena Contreras"], colonias: [] },
  { nombre: "Centro", costo: 150, alcaldias: ["Benito Juárez", "Álvaro Obregón", "Iztapalapa"], colonias: [] },
  { nombre: "Norte", costo: 200, alcaldias: ["Cuajimalpa", "Cuajimalpa de Morelos", "Miguel Hidalgo", "Cuauhtémoc", "Azcapotzalco"], colonias: ["Santa Fe"] },
];

export const zonaNueva = (): ZonaEnvioAdmin => ({ nombre: "", costo: 0, alcaldias: [], colonias: [] });

/** Minúsculas, sin acentos ni signos: "Álvaro Obregón" → "alvaro obregon". */
export const clave = (t: string): string =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Lee el campo `zonas` del documento. Lo que no sea una zona válida se ignora. */
export function leerZonas(v: unknown): ZonaEnvioAdmin[] {
  if (!Array.isArray(v)) return [];
  const textos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  const zonas: ZonaEnvioAdmin[] = [];
  for (const z of v) {
    const d = z as Record<string, unknown> | null;
    const nombre = typeof d?.nombre === "string" ? d.nombre.trim() : "";
    const costo = typeof d?.costo === "number" && Number.isFinite(d.costo) ? d.costo : null;
    if (!nombre || costo === null) continue;
    zonas.push({ nombre, costo, alcaldias: textos(d?.alcaldias), colonias: textos(d?.colonias) });
  }
  return zonas;
}

/** "Tlalpan, Coyoacán" o una por renglón → lista sin vacíos ni repetidos. */
export function textoALista(t: string): string[] {
  const vistos = new Set<string>();
  return t
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => {
      const k = clave(s);
      if (!k || vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
}

export const listaATexto = (l: readonly string[]): string => l.join("\n");

/** null = todo bien; si no, qué corregir (en español, para mostrarlo tal cual). */
export function validarZonas(zonas: readonly ZonaEnvioAdmin[]): string | null {
  if (zonas.length === 0) return "Deja al menos una zona de envío.";
  const nombres = new Set<string>();
  const alcaldias = new Map<string, string>();
  for (const [i, z] of zonas.entries()) {
    const etiqueta = z.nombre.trim() || `La zona ${i + 1}`;
    if (!z.nombre.trim()) return `${etiqueta} necesita un nombre.`;
    const k = clave(z.nombre);
    if (nombres.has(k)) return `Hay dos zonas llamadas "${z.nombre.trim()}".`;
    nombres.add(k);
    if (!Number.isFinite(z.costo) || z.costo < 0) return `El costo de ${etiqueta} no es válido.`;
    if (z.alcaldias.length === 0 && z.colonias.length === 0) return `${etiqueta} necesita al menos una alcaldía o colonia.`;
    for (const a of z.alcaldias) {
      const dueña = alcaldias.get(clave(a));
      if (dueña) return `"${a}" está en ${dueña} y en ${etiqueta}: déjala en una sola.`;
      alcaldias.set(clave(a), etiqueta);
    }
  }
  return null;
}

/** Lo que se guarda en Firestore (sin espacios de más). */
export const aDocumentoZonas = (zonas: readonly ZonaEnvioAdmin[]) =>
  zonas.map((z) => ({ nombre: z.nombre.trim(), costo: Math.round(z.costo * 100) / 100, alcaldias: z.alcaldias, colonias: z.colonias }));
