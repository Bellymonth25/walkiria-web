import "./styles.css";
import "./factura.css";
import { iniciarComun } from "./comun";
import { firebase } from "./data/temporada";
import { dinero } from "./lib/formato";
import {
  ErrorFunction, limpiarRfc, llamar, regimenesPara, usosPara, validar,
  type DatosFiscales, type Errores,
} from "./lib/factura";

iniciarComun();

interface Pedido {
  orderNumber: number;
  clientName: string;
  total: number;
  status: string | null;
  fiscal: DatosFiscales | null;
}

const params = new URLSearchParams(location.search);
const token = params.get("t") || "";
// La app DEV manda &dev=1: los datos van al proyecto de pruebas
const proyecto = params.get("dev") === "1" ? "walkiria-os-dev" : firebase.proyecto;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = el<HTMLFormElement>("facForm");
const rfc = el<HTMLInputElement>("fRfc");
const nombre = el<HTMLInputElement>("fName");
const cp = el<HTMLInputElement>("fZip");
const regimen = el<HTMLSelectElement>("fRegime");
const uso = el<HTMLSelectElement>("fUse");
const correo = el<HTMLInputElement>("fEmail");
const enviar = el<HTMLButtonElement>("facEnviar");

function opciones(select: HTMLSelectElement, items: ReadonlyArray<readonly [string, string, ...unknown[]]>, vacio?: string) {
  const actual = select.value;
  select.replaceChildren();
  if (vacio) select.append(new Option(vacio, ""));
  for (const [clave, texto] of items) select.append(new Option(`${clave} · ${texto}`, clave));
  if ([...select.options].some((o) => o.value === actual)) select.value = actual;
}

function refrescarListas() {
  opciones(regimen, regimenesPara(rfc.value), "Elige tu régimen");
  const usoAntes = uso.value || "G03";
  opciones(uso, usosPara(regimen.value));
  uso.value = [...uso.options].some((o) => o.value === usoAntes) ? usoAntes : (uso.options[0]?.value ?? "S01");
}

const datos = (): DatosFiscales => ({
  rfc: rfc.value,
  name: nombre.value.trim().toUpperCase(),
  zipCode: cp.value,
  regime: regimen.value,
  cfdiUse: uso.value,
  email: correo.value.trim(),
});

function mostrarErrores(e: Errores) {
  form.querySelectorAll<HTMLElement>("[data-err]").forEach((s) => {
    const msg = e[s.dataset.err as keyof DatosFiscales] || "";
    s.textContent = msg;
    s.closest(".fac-campo")?.classList.toggle("con-error", !!msg);
  });
}

function error(texto: string) {
  const caja = el<HTMLDivElement>("facError");
  caja.textContent = texto;
  caja.hidden = false;
}

rfc.addEventListener("input", () => {
  rfc.value = limpiarRfc(rfc.value);
  refrescarListas();
});
cp.addEventListener("input", () => { cp.value = cp.value.replace(/\D/g, "").slice(0, 5); });
regimen.addEventListener("change", refrescarListas);

let mostrandoErrores = false;
form.addEventListener("input", () => { if (mostrandoErrores) mostrarErrores(validar(datos())); });
form.addEventListener("change", () => { if (mostrandoErrores) mostrarErrores(validar(datos())); });

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const d = datos();
  const e = validar(d);
  mostrandoErrores = true;
  mostrarErrores(e);
  if (Object.keys(e).length) {
    form.querySelector<HTMLElement>(".con-error input, .con-error select")?.focus();
    return;
  }
  enviar.disabled = true;
  enviar.textContent = "Enviando…";
  el<HTMLDivElement>("facError").hidden = true;
  try {
    await llamar(proyecto, "guardarDatosFiscales", { token, fiscal: d });
    form.hidden = true;
    el<HTMLDivElement>("facGracias").hidden = false;
    el<HTMLElement>("facGracias").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (err) {
    const det = err instanceof ErrorFunction ? (err.details as { errores?: Errores } | undefined) : undefined;
    if (det?.errores) mostrarErrores(det.errores);
    error(err instanceof ErrorFunction && err.status !== "UNAVAILABLE" && err.status !== "INTERNAL"
      ? err.message
      : "No pudimos mandar tus datos. Revisa tu internet e intenta otra vez.");
  } finally {
    enviar.disabled = false;
    enviar.textContent = "Enviar mis datos";
  }
});

async function iniciar() {
  const pedido = el<HTMLParagraphElement>("facPedido");
  if (!token) {
    pedido.hidden = true;
    error("Este link no es válido. Pídenos uno nuevo por WhatsApp.");
    return;
  }
  try {
    const p = await llamar<Pedido>(proyecto, "facturaDatos", { token });
    const nombreCliente = p.clientName.trim().split(/\s+/)[0];
    pedido.textContent = `Pedido #${p.orderNumber}${nombreCliente ? ` · ${nombreCliente}` : ""} · ${dinero(p.total)}`;
    if (p.status === "FACTURADA") {
      el<HTMLDivElement>("facHecha").hidden = false;
      return;
    }
    if (p.fiscal) {
      rfc.value = p.fiscal.rfc;
      nombre.value = p.fiscal.name;
      cp.value = p.fiscal.zipCode;
      correo.value = p.fiscal.email;
    }
    refrescarListas();
    if (p.fiscal) {
      regimen.value = p.fiscal.regime;
      refrescarListas();
      uso.value = p.fiscal.cfdiUse;
    }
    form.hidden = false;
  } catch (err) {
    pedido.hidden = true;
    error(err instanceof ErrorFunction && err.status === "NOT_FOUND"
      ? "Este link no es válido. Pídenos uno nuevo por WhatsApp."
      : "No pudimos abrir tu pedido. Revisa tu internet y vuelve a cargar la página.");
  }
}

iniciar();
