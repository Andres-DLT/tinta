import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";

export function translateAuthError(error: AuthError): string {
  if (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500) {
    return "No se pudo conectar con el servicio de acceso de Tinta. Vuelve a intentarlo en unos minutos.";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "Email o contraseña incorrectos.";
    case "email_not_confirmed":
      return "Confirma tu email antes de iniciar sesión (revisa tu bandeja de entrada).";
    case "user_already_exists":
    case "email_exists":
      return "Ya existe una cuenta con este email.";
    case "weak_password":
      return "La contraseña es demasiado débil. Usa al menos 8 caracteres.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Demasiados intentos. Espera un momento y vuelve a probar.";
    case "signup_disabled":
      return "El registro de nuevas cuentas está desactivado.";
    case "email_address_invalid":
      return "Introduce un email válido.";
    default:
      return "No se pudo completar la solicitud. Revisa los datos e inténtalo de nuevo.";
  }
}
