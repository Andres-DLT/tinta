import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { translateAuthError } from "../src/lib/supabase/auth-error";

test("un fallo de conexión no se presenta como credenciales incorrectas", () => {
  for (const error of [
    new AuthRetryableFetchError("fetch failed", 0),
    new AuthApiError("gateway unavailable", 503, undefined),
  ]) {
    const message = translateAuthError(error);
    assert.match(message, /servicio de acceso/);
    assert.ok(!message.includes(error.message));
  }
});

test("conserva el mensaje de credenciales inválidas y evita mostrar errores internos", () => {
  assert.equal(
    translateAuthError(new AuthApiError("invalid login", 400, "invalid_credentials")),
    "Email o contraseña incorrectos.",
  );
  assert.doesNotMatch(translateAuthError(new AuthApiError("internal detail", 400, undefined)), /internal detail/);
});
