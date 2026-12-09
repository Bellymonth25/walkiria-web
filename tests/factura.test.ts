import { describe, expect, it } from "vitest";
import { limpiarRfc, regimenesPara, usosPara, validar } from "../src/lib/factura";

const ok = { rfc: "PEAA800101AB3", name: "ANA PÉREZ", zipCode: "52140", regime: "612", cfdiUse: "G03", email: "" };

describe("datos fiscales", () => {
  it("acepta datos completos de persona física", () => expect(validar(ok)).toEqual({}));
  it("limpia el RFC", () => expect(limpiarRfc("peaa-800101 ab3")).toBe("PEAA800101AB3"));
  it("régimen de persona en RFC de empresa es error", () =>
    expect(validar({ ...ok, rfc: "ABC800101AB3" }).regime).toBeTruthy());
  it("con sueldos y salarios solo se puede S01", () => {
    expect(usosPara("605").map((u) => u[0])).toEqual(["S01"]);
    expect(validar({ ...ok, regime: "605" }).cfdiUse).toBeTruthy();
  });
  it("filtra regímenes por tipo de RFC", () => {
    expect(regimenesPara("ABC800101AB3").every((r) => r[3])).toBe(true);
    expect(regimenesPara("PEAA800101AB3").every((r) => r[2])).toBe(true);
  });
  it("CP y correo", () => {
    const e = validar({ ...ok, zipCode: "123", email: "x@" });
    expect(e.zipCode).toBeTruthy();
    expect(e.email).toBeTruthy();
  });
});
