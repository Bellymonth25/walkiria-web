import { describe, expect, it } from "vitest";
import { ZONAS_DE_SIEMPRE, aDocumentoZonas, leerZonas, textoALista, validarZonas, zonaNueva } from "../src/lib/envios";

describe("zonas de envío del panel", () => {
  it("las zonas de siempre son válidas", () => {
    expect(validarZonas(ZONAS_DE_SIEMPRE)).toBeNull();
  });

  it("lee el documento e ignora lo que no es una zona", () => {
    const z = leerZonas([{ nombre: " Sur ", costo: 100, alcaldias: ["Tlalpan", 3] }, { nombre: "", costo: 5 }, { nombre: "X" }, "basura"]);
    expect(z).toEqual([{ nombre: "Sur", costo: 100, alcaldias: ["Tlalpan"], colonias: [] }]);
    expect(leerZonas(undefined)).toEqual([]);
  });

  it("convierte texto en lista sin vacíos ni repetidos", () => {
    expect(textoALista("Tlalpan, Coyoacán\n\n coyoacan ;Xochimilco")).toEqual(["Tlalpan", "Coyoacán", "Xochimilco"]);
  });

  it("pide nombre, costo y al menos una alcaldía o colonia", () => {
    expect(validarZonas([])).toMatch(/al menos una zona/);
    expect(validarZonas([zonaNueva()])).toMatch(/nombre/);
    expect(validarZonas([{ nombre: "Sur", costo: -1, alcaldias: ["Tlalpan"], colonias: [] }])).toMatch(/costo/);
    expect(validarZonas([{ nombre: "Sur", costo: 100, alcaldias: [], colonias: [] }])).toMatch(/alcaldía o colonia/);
  });

  it("no deja nombres ni alcaldías repetidos entre zonas", () => {
    const sur = { nombre: "Sur", costo: 100, alcaldias: ["Tlalpan"], colonias: [] };
    expect(validarZonas([sur, { ...sur, nombre: "sur", alcaldias: ["Coyoacán"] }])).toMatch(/dos zonas/);
    expect(validarZonas([sur, { nombre: "Centro", costo: 150, alcaldias: ["tlalpán"], colonias: [] }])).toMatch(/una sola/);
  });

  it("una colonia puede ir en otra zona que su alcaldía (Santa Fe)", () => {
    expect(validarZonas([
      { nombre: "Centro", costo: 150, alcaldias: ["Álvaro Obregón"], colonias: [] },
      { nombre: "Norte", costo: 200, alcaldias: [], colonias: ["Santa Fe"] },
    ])).toBeNull();
  });

  it("guarda el costo con centavos y sin espacios", () => {
    expect(aDocumentoZonas([{ nombre: " Edomex ", costo: 300.456, alcaldias: ["Naucalpan"], colonias: [] }]))
      .toEqual([{ nombre: "Edomex", costo: 300.46, alcaldias: ["Naucalpan"], colonias: [] }]);
  });
});
