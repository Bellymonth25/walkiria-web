import type { Linea, Pedido, Presentacion, Producto, TamanoEmpaque, ZonaEnvio } from "../types";
import { combo, empaques, maquila, pavo } from "../data/temporada";
import { desgloseCombo, importeCombo, minPersonasCombo, type ParteCombo, personasCombo, recetaDe } from "./combo";
import { dinero, enLista, kilos, normalizar } from "./formato";

/** "Pechuga de pavo horneada 0.5 kg" / "2 piernas de pavo (aprox. 700 g c/u)". */
function textoParteCombo(x: ParteCombo): string {
  if (x.unidad !== "PIEZA") return `${x.nombre} ${kilos(x.cantidad)}`;
  const gramos = x.kgAprox && x.cantidad > 0 ? ` (aprox. ${Math.round((x.kgAprox / x.cantidad) * 1000)} g c/u)` : "";
  // "Pierna de Pavo Horneada 2 pzas": igual que las partes por kilo, nombre y luego cuánto
  return `${x.nombre} ${x.cantidad} ${x.cantidad === 1 ? "pza" : "pzas"}${gramos}`;
}

// ---------- Presentación ----------

export const nombrePresentacion: Record<Presentacion, string> = {
  acrilico: "Acrílico",
  bolsa: "Bolsa o caja de cartón",
  vacio: "Al vacío",
  charola: "Charola de aluminio",
};

/** Opciones de presentación que aplican a un producto. La primera es la de default (sin costo). */
export function presentaciones(p: Producto): Presentacion[] {
  if (p.unidad === "pza" || p.maquila) return [];
  return p.pavoEntero || p.pieza ? ["bolsa", "vacio", "charola"] : ["acrilico", "vacio", "charola"];
}

/** Si el producto lleva empaque que mostrar (presentación elegible, o la charola fija del combo). */
export const llevaEmpaque = (p: Producto): boolean => presentaciones(p).length > 0 || Boolean(p.combo);

export const tieneCosto = (pr: Presentacion): pr is "vacio" | "charola" => pr === "vacio" || pr === "charola";

export interface Empaque {
  tamano: TamanoEmpaque;
  piezas: number;
  precio: number;
}

/** Tamaño de bolsa/charola para cierta cantidad de kg (máximo una grande). */
export function tamanoPara(kg: number): TamanoEmpaque {
  const c = empaques.capacidad;
  return kg <= c.chica ? "chica" : kg <= c.mediana ? "mediana" : "grande";
}

/**
 * Cuántos empaques lleva un producto. Si no cabe en una grande, se reparte en partes iguales
 * (6 kg → 2 grandes de 3 kg). Los pavos enteros van en un empaque grande por pavo.
 */
export function empaquesDe(p: Producto, l: Linea): Empaque[] {
  // El combo va siempre en una charola mediana, que se cobra aparte.
  if (p.combo) return [{ tamano: "mediana", piezas: 1, precio: empaques.precio.charola.mediana }];
  if (!presentaciones(p).length || !tieneCosto(l.presentacion)) return [];
  const precios = empaques.precio[l.presentacion];
  if (p.pavoEntero) return [{ tamano: "grande", piezas: l.cantidad, precio: precios.grande }];
  if (p.pieza) {
    const tamano = tamanoPara(p.pieza.kgEstimado);
    return [{ tamano, piezas: l.cantidad, precio: precios[tamano] }];
  }
  const kg = l.cantidad;
  const piezas = Math.max(1, Math.ceil(kg / empaques.capacidad.grande - 1e-9));
  const tamano = tamanoPara(kg / piezas);
  return [{ tamano, piezas, precio: precios[tamano] }];
}

/** Cómo va el producto, para que en el mensaje y en el pedido se entienda sin dudas: "en charola de aluminio". */
export const vaEn: Record<Presentacion, string> = {
  acrilico: "en acrílico",
  bolsa: "en bolsa o caja de cartón",
  vacio: "al vacío",
  charola: "en charola de aluminio",
};

export function textoEmpaques(pr: Presentacion, es: readonly Empaque[]): string {
  if (!es.length) return nombrePresentacion[pr] + " (sin costo)";
  const tipo = pr === "vacio" ? ["bolsa al vacío", "bolsas al vacío"] : ["charola", "charolas"];
  return es
    .map((e) => {
      const plural = e.piezas > 1;
      const tam = plural ? `${e.tamano}s` : e.tamano;
      return `${e.piezas} ${plural ? tipo[1] : tipo[0]} ${tam} (+${dinero(e.piezas * e.precio)})`;
    })
    .join(", ");
}

// ---------- Maquila ----------

export const llevaRelleno = (l: Linea): boolean => l.tipoMaquila === maquila.tipoConRelleno;

/** "Lomo Mechado", o lo que escribió el cliente en "Otro". */
export function nombreMaquila(l: Linea): string {
  if (l.tipoMaquila === "Otro") return l.otroMaquila.trim() || "Otro";
  return l.tipoMaquila;
}

/** Kilos de relleno sugeridos para un pavo de cierto peso. */
export function rellenoSugerido(kgPavo: number): number {
  return maquila.rellenoSugerido.find((r) => kgPavo <= r.hastaKg)?.kgRelleno ?? 1;
}

/** Si el cliente no ha tocado el relleno, se ajusta solo al peso del pavo. */
export function conRellenoSugerido(l: Linea): Linea {
  return l.rellenoManual ? l : { ...l, kgRelleno: rellenoSugerido(l.cantidad) };
}

/** La maquila necesita saber qué carne trae el cliente. */
export const maquilaIncompleta = (l: Linea): boolean =>
  !l.tipoMaquila || (l.tipoMaquila === "Otro" && !l.otroMaquila.trim());

// ---------- Cantidades ----------

/** Productos que se agregan como varias líneas independientes (cada maquila, cada pavo). */
export const variasLineas = (p: Producto): boolean => Boolean(p.maquila || p.pavoEntero || p.combo);

/** Id de la línea en el pedido. Cada versión va aparte: "pechuga-pavo~horneada". */
export const idLinea = (p: Producto, version = ""): string =>
  version ? `${p.id}~${normalizar(version).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : p.id;

/** Mínimo de kilos de un pavo completo: el propio del producto o el general. */
export const kgMinimoPavo = (p: Producto): number => p.kgMinimoCompleto ?? pavo.kgMinimoCompleto;

export function nuevaLinea(p: Producto, version = ""): Linea {
  return {
    productoId: p.id,
    // Maquila: el cliente escribe cuánto pesa su carne (empieza vacío).
    // Combo: la cantidad es el número de personas.
    cantidad: p.maquila ? 0 : p.combo ? combo.personasDefault : 1,
    tamano: "completo",
    kgPorPavo: kgMinimoPavo(p),
    presentacion: p.combo ? "charola" : (presentaciones(p)[0] ?? "acrilico"),
    tipoMaquila: "",
    otroMaquila: "",
    kgRelleno: 1,
    rellenoManual: false,
    nota: "",
    version: p.versiones?.includes(version) ? version : "",
  };
}

/** kg que se van a cobrar (estimado en pavos enteros). En piezas regresa 0. */
export function kgDe(p: Producto, l: Linea): number {
  if (p.pavoEntero) return l.cantidad * (l.tamano === "completo" || p.soloCompleto ? Math.max(kgMinimoPavo(p), l.kgPorPavo) : pavo.kgMedio.estimado);
  if (p.pieza) return l.cantidad * p.pieza.kgEstimado;
  return p.unidad === "kg" ? l.cantidad : 0;
}

export function importeProducto(p: Producto, l: Linea): number {
  if (p.combo) return importeCombo(p, l);
  if (p.unidad === "pza") return p.precio * l.cantidad;
  const relleno = p.maquila && llevaRelleno(l) ? maquila.precioRellenoKg * l.kgRelleno : 0;
  return redondear2(p.precio * kgDe(p, l) + relleno);
}

export function importeEmpaques(p: Producto, l: Linea): number {
  return empaquesDe(p, l).reduce((a, e) => a + e.piezas * e.precio, 0);
}

export const importeLinea = (p: Producto, l: Linea): number => importeProducto(p, l) + importeEmpaques(p, l);

/** Lo que se escribe en el pedido: "6 kg", "2 pzas", "1 pavo completo (aprox. 5 kg)". */
export function textoCantidad(p: Producto, l: Linea): string {
  if (p.combo) return `para ${desgloseCombo(p, l).personas} personas`;
  if (p.pavoEntero) {
    const n = l.cantidad;
    const cu = n === 1 ? "" : " c/u";
    if (l.tamano === "medio" && !p.soloCompleto) return `${n} ${n === 1 ? "medio pavo" : "medios pavos"} (${pavo.kgMedio.min} a ${pavo.kgMedio.max} kg${cu})`;
    return `${n} ${n === 1 ? "pavo completo" : "pavos completos"} (aprox. ${kilos(Math.max(kgMinimoPavo(p), l.kgPorPavo))}${cu})`;
  }
  if (p.pieza) {
    const { nombre, plural, kgMin, kgMax } = p.pieza;
    const n = l.cantidad;
    // Con un solo peso (del súper panel) no hay rango: "2 piernas (≈ 0.7 kg c/u, aprox. 1.4 kg)".
    const cu = kgMin === kgMax ? `≈ ${kgMin} kg c/u` : `${kgMin} a ${kgMax} kg c/u`;
    return `${n} ${n === 1 ? nombre : plural} (${cu}, aprox. ${kilos(kgDe(p, l))})`;
  }
  if (p.maquila) return `aprox. ${kilos(l.cantidad)}`;
  return p.unidad === "pza" ? `${l.cantidad} ${l.cantidad === 1 ? "pza" : "pzas"}` : kilos(l.cantidad);
}

/** Nombre del renglón en el pedido: "Pavo Relleno" o "Maquila de Lomo Mechado". */
export const nombreLinea = (p: Producto, l: Linea): string =>
  p.maquila ? `Maquila de ${nombreMaquila(l) || "carne"}` : l.version ? `${p.nombre} ${l.version.toLowerCase()}` : p.nombre;

const porKilo = (p: Producto): boolean => p.unidad === "kg" && !p.pavoEntero && !p.pieza;

/** Paso de los botones + y −. */
export const paso = (p: Producto): number => (porKilo(p) ? 0.5 : 1);

/** Limpia lo que el cliente escribe. Regresa null si no es un número válido. */
export function normalizarCantidad(p: Producto, valor: number): number | null {
  if (p.combo) return Number.isFinite(valor) && valor > 0 ? personasCombo(p, valor) : null;
  if (p.maquila) return Number.isFinite(valor) && valor >= 0 ? Math.round(valor * 100) / 100 : null;
  if (!Number.isFinite(valor) || valor <= 0) return null;
  if (!porKilo(p)) return Math.max(1, Math.round(valor));
  return Math.max(0.25, Math.round(valor * 100) / 100);
}

export function normalizarKgPavo(p: Producto, valor: number): number {
  const minimo = kgMinimoPavo(p);
  if (!Number.isFinite(valor)) return minimo;
  return Math.max(minimo, Math.round(valor * 2) / 2);
}

/** Kilos de relleno: 0 o más, en cuartos de kilo. */
export function normalizarKgRelleno(valor: number): number {
  if (!Number.isFinite(valor) || valor < 0) return 0;
  return Math.round(valor * 4) / 4;
}

export function aumentar(p: Producto, actual: number): number {
  if (p.combo) return personasCombo(p, actual + 1);
  return redondear1(actual + paso(p));
}

/** Regresa 0 cuando ya no queda nada (el producto sale del pedido; la maquila se queda en 0 kg). */
export function disminuir(p: Producto, actual: number): number {
  const n = redondear1(actual - paso(p));
  if (p.maquila) return Math.max(0, n);
  if (p.combo) return n < minPersonasCombo(p) ? 0 : n;
  return n < (porKilo(p) ? 0.25 : 1) ? 0 : n;
}

const redondear1 = (n: number): number => Math.round(n * 10) / 10;
const redondear2 = (n: number): number => Math.round(n * 100) / 100;

// ---------- Pedido ----------

export interface Renglon {
  id: string;
  producto: Producto;
  linea: Linea;
  importe: number;
}

/** Renglones en el orden del catálogo (y de captura, para varias maquilas). */
export function renglones(pedido: Pedido, catalogo: readonly Producto[]): Renglon[] {
  const entradas = Object.entries(pedido.lineas);
  return catalogo.flatMap((p) =>
    entradas
      .filter(([, l]) => l.productoId === p.id)
      // Las versiones van en el orden del catálogo (horneada, adobada, mechada).
      .sort(([, a], [, b]) => (p.versiones?.indexOf(a.version) ?? 0) - (p.versiones?.indexOf(b.version) ?? 0))
      .map(([id, l]) => ({ id, producto: p, linea: l, importe: importeLinea(p, l) })),
  );
}

export interface ResumenEmpaque {
  presentacion: "vacio" | "charola";
  /** "Charolas de aluminio" / "Bolsas al vacío". */
  nombre: string;
  piezas: number;
  importe: number;
  /** "2 chicas · 1 grande". */
  tamanos: string;
}

/**
 * Empaques con costo de todo el pedido, juntos por tipo (charolas, bolsas al vacío), para mostrarlos
 * desglosados junto al total. `productos` es lo que cuestan los productos sin empaque.
 */
export function resumenEmpaques(pedido: Pedido, catalogo: readonly Producto[]): { productos: number; empaques: ResumenEmpaque[] } {
  const filas = renglones(pedido, catalogo);
  const grupos = new Map<"vacio" | "charola", { piezas: number; importe: number; tamanos: Map<TamanoEmpaque, number> }>();
  for (const r of filas) {
    for (const e of empaquesDe(r.producto, r.linea)) {
      const pr = r.linea.presentacion as "vacio" | "charola";
      const g = grupos.get(pr) ?? { piezas: 0, importe: 0, tamanos: new Map<TamanoEmpaque, number>() };
      g.piezas += e.piezas;
      g.importe += e.piezas * e.precio;
      g.tamanos.set(e.tamano, (g.tamanos.get(e.tamano) ?? 0) + e.piezas);
      grupos.set(pr, g);
    }
  }
  const empaques = (["charola", "vacio"] as const).flatMap((pr) => {
    const g = grupos.get(pr);
    if (!g) return [];
    const tamanos = (["chica", "mediana", "grande"] as const)
      .filter((t) => g.tamanos.has(t))
      .map((t) => `${g.tamanos.get(t)} ${g.tamanos.get(t) === 1 ? t : `${t}s`}`)
      .join(" · ");
    return [{ presentacion: pr, nombre: pr === "charola" ? "Charolas de aluminio" : "Bolsas al vacío", piezas: g.piezas, importe: g.importe, tamanos }];
  });
  return { productos: filas.reduce((a, r) => a + importeProducto(r.producto, r.linea), 0), empaques };
}

/** Valor de "Otra alcaldía": no tiene precio fijo, se confirma por WhatsApp. */
export const OTRA_ALCALDIA = "otra";

export const zonaDe = (alcaldia: string, zonas: readonly ZonaEnvio[]): ZonaEnvio | undefined =>
  zonas.find((z) => z.alcaldias.includes(alcaldia));

/** Alcaldía válida para guardar en el pedido; cualquier otra cosa queda sin elegir. */
export const alcaldiaValida = (alcaldia: unknown, zonas: readonly ZonaEnvio[]): string =>
  typeof alcaldia === "string" && (alcaldia === OTRA_ALCALDIA || zonaDe(alcaldia, zonas)) ? alcaldia : "";

export function costoEnvio(pedido: Pedido, zonas: readonly ZonaEnvio[]): number {
  return pedido.modo === "domicilio" ? (zonaDe(pedido.alcaldia, zonas)?.costo ?? 0) : 0;
}

/** A domicilio fuera de las zonas: el envío se cotiza por WhatsApp. */
export const envioPorConfirmar = (pedido: Pedido): boolean =>
  pedido.modo === "domicilio" && pedido.alcaldia === OTRA_ALCALDIA;

export function total(pedido: Pedido, catalogo: readonly Producto[], zonas: readonly ZonaEnvio[]): number {
  return renglones(pedido, catalogo).reduce((a, r) => a + r.importe, 0) + costoEnvio(pedido, zonas);
}

/** Lo que le falta al cliente para poder mandar el pedido. Vacío = listo. */
export function faltantes(pedido: Pedido, catalogo: readonly Producto[]): string[] {
  const f: string[] = [];
  const filas = renglones(pedido, catalogo);
  if (filas.length === 0) f.push("al menos un producto");
  const maquilas = filas.filter((r) => r.producto.maquila);
  if (maquilas.some((r) => maquilaIncompleta(r.linea))) f.push("qué carne nos trae para la maquila");
  if (maquilas.some((r) => r.linea.cantidad <= 0)) f.push("el peso aproximado de su carne");
  if (!pedido.nombre.trim()) f.push("tu nombre");
  if (pedido.fecha === null) f.push("el día de entrega");
  if (pedido.modo === "domicilio" && !pedido.alcaldia) f.push("tu alcaldía");
  if (pedido.modo === "domicilio" && !pedido.direccion.trim()) f.push("la dirección de entrega");
  return f;
}

export const textoFaltantes = (f: readonly string[]): string => (f.length ? `Falta ${enLista(f)}.` : "");

export interface ContextoMensaje {
  catalogo: readonly Producto[];
  zonas: readonly ZonaEnvio[];
  /** Ej. "Miércoles 23 de diciembre". */
  nombreDia: string;
  /** Fecha sujeta a disponibilidad (23 y 30 de diciembre). */
  diaSujeto?: boolean;
  tardio: boolean;
}

/** Texto que se manda por WhatsApp. El nombre va primero para que en mostrador lo busquen rápido. */
export function mensaje(pedido: Pedido, ctx: ContextoMensaje): string {
  const filas = renglones(pedido, ctx.catalogo);
  const envio = costoEnvio(pedido, ctx.zonas);
  const lineas: string[] = [
    ctx.tardio
      ? "Hola, quiero hacer un pedido tardío (sé que está sujeto a disponibilidad):"
      : "Hola, quiero hacer un pedido de Navidad:",
    `Nombre: ${pedido.nombre.trim()}`,
    "",
  ];
  for (const r of filas) {
    const { producto: p, linea: l } = r;
    lineas.push(`• ${nombreLinea(p, l)}, ${textoCantidad(p, l)}: ${dinero(importeProducto(p, l))}`);
    if (p.maquila && llevaRelleno(l)) lineas.push(`   Con ${kilos(l.kgRelleno)} de relleno`);
    // Producción necesita el desglose del combo para armarlo, con el precio de cada parte.
    if (p.combo) {
      const d = desgloseCombo(p, l);
      lineas.push("   Lleva:");
      for (const parte of d.partes.filter((x) => x.incluida)) {
        lineas.push(`   - ${textoParteCombo(parte)}: ${dinero(parte.importe)}`);
      }
      // Las partes que el cliente quitó se dicen, para que en mostrador no las agreguen.
      for (const parte of d.partes.filter((x) => !x.incluida && x.opcional)) {
        lineas.push(`   - Sin ${parte.nombre.toLowerCase()}`);
      }
      lineas.push(`   Va en una misma charola de aluminio: ${textoEmpaques("charola", empaquesDe(p, l))}`);
      const instrucciones = recetaDe(p)?.instrucciones;
      if (instrucciones) lineas.push(`   ${instrucciones}`);
      if (d.partes.some((x) => x.incluida && x.unidad === "PIEZA")) {
        lineas.push("   Precio estimado: varía según el peso de las piernas");
      }
    }
    if (presentaciones(p).length) {
      const es = empaquesDe(p, l);
      lineas.push(`   Va ${vaEn[l.presentacion]}${es.length ? `: ${textoEmpaques(l.presentacion, es)}` : " (sin costo)"}`);
    }
    if (l.nota.trim()) lineas.push(`   Nota: ${l.nota.trim()}`);
  }
  if (filas.some((r) => r.producto.maquila)) {
    lineas.push("", `Llevaré la carne para la maquila a la tienda al menos ${maquila.diasAnticipacion} días antes de la entrega.`);
  }
  const zona = zonaDe(pedido.alcaldia, ctx.zonas);
  const destino = zona ? `${pedido.alcaldia} (${zona.nombre})` : "otra zona, ¿me confirman si llegan y el costo del envío?";
  lineas.push("", `Entrega: ${pedido.modo === "tienda" ? "Recojo en tienda" : `A domicilio, ${destino}`}`);
  if (pedido.modo === "domicilio") {
    lineas.push(`Dirección: ${pedido.direccion.trim()}`);
    if (pedido.referencias.trim()) lineas.push(`Referencias: ${pedido.referencias.trim()}`);
  }
  lineas.push(`Día: ${ctx.nombreDia}${ctx.diaSujeto ? " (sujeto a disponibilidad)" : ""}`);
  if (pedido.modo === "domicilio") {
    lineas.push(
      "Entiendo que no hay hora de llegada y debo estar disponible todo el día, y que debo liquidar el 100% a más tardar 1 día antes de la entrega o el pedido se cancela y no se envía.",
    );
  }
  if (pedido.nota.trim()) lineas.push(`Nota del pedido: ${pedido.nota.trim()}`);
  // Con empaques de costo se desglosa de dónde sale el total: productos + charolas o bolsas (+ envío).
  const { productos: sub, empaques: emp } = resumenEmpaques(pedido, ctx.catalogo);
  if (emp.length) {
    lineas.push("", `Productos: ${dinero(sub)}`);
    for (const e of emp) lineas.push(`${e.nombre} (${e.piezas}): ${dinero(e.importe)}`);
  }
  const t = total(pedido, ctx.catalogo, ctx.zonas);
  const notaEnvio = envio ? ` (incluye envío ${dinero(envio)})` : envioPorConfirmar(pedido) ? " más envío por confirmar" : "";
  lineas.push(`Total estimado: ${dinero(t)}${notaEnvio}`);
  return lineas.join("\n");
}

export const enlaceWhatsApp = (numero: string, texto: string): string =>
  `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
