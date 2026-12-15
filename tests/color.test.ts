import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrastRatio, labelColors, readableTextColor } from "../src/lib/color";

// Paleta que asigna la migración a cada usuario nuevo.
const PALETTE = ["#e11d48", "#db2777", "#9333ea", "#4f46e5", "#2563eb", "#0284c7", "#0d9488", "#059669", "#65a30d", "#ca8a04", "#ea580c", "#dc2626"];

describe("etiquetas de cursor", () => {
  it("cada color de la paleta tiene texto con contraste AA (4.5:1)", () => {
    for (const color of PALETTE) {
      const { background, text } = labelColors(color);
      assert.ok(contrastRatio(background, text) >= 4.5, `${color} → ${background}/${text}: ${contrastRatio(background, text).toFixed(2)}`);
    }
  });

  it("usa blanco sobre colores oscuros y oscuro sobre claros", () => {
    assert.equal(readableTextColor("#1e3a8a"), "#ffffff");
    assert.equal(readableTextColor("#fde047"), "#111827");
    assert.equal(readableTextColor("no-es-color"), "#ffffff");
  });
});
