import "server-only";

export interface InviteEmailPayload {
  to: string;
  inviterName: string;
  documentTitle: string;
  documentUrl: string;
  roleLabel: "Editor" | "Lector";
  isPendingAccount: boolean;
}

export interface InviteEmailResult {
  sent: boolean;
  reason?: "not_configured" | "failed";
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Envía un correo de invitación mediante la API REST de Resend si `RESEND_API_KEY`
 * está definida. Si no está configurada, devuelve `{ sent: false, reason: "not_configured" }`
 * sin interrumpir el flujo de invitación.
 */
export async function sendInviteEmail(payload: InviteEmailPayload): Promise<InviteEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: "not_configured" };

  const from = process.env.INVITE_FROM_EMAIL ?? "Tinta <invitaciones@tinta-docs.vercel.app>";
  const safeInviter = escapeHtml(payload.inviterName);
  const safeTitle = escapeHtml(payload.documentTitle || "Archivo sin título");
  const safeUrl = escapeHtml(payload.documentUrl);
  const ctaText = payload.isPendingAccount ? "Crear cuenta y abrir archivo" : "Abrir archivo";

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; color: #171614; background: #fcfbf8; border: 1px solid #dcd6c8; border-radius: 12px;">
      <p style="font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1b4d89; margin: 0 0 12px;">Tinta · Espacio colaborativo</p>
      <h1 style="font-family: Georgia, serif; font-size: 22px; margin: 0 0 14px;">${safeInviter} te invitó a colaborar</h1>
      <p style="font-size: 15px; line-height: 1.6; color: #464138; margin: 0 0 20px;">
        Te compartió acceso de <strong>${payload.roleLabel}</strong> al archivo <strong>«${safeTitle}»</strong>.
        ${payload.isPendingAccount ? "Cuando crees tu cuenta con este correo, el archivo aparecerá automáticamente en tu espacio." : ""}
      </p>
      <a href="${safeUrl}" style="display: inline-block; background: #1b4d89; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 20px; border-radius: 8px;">${ctaText}</a>
      <p style="font-size: 12px; color: #7a7367; margin: 24px 0 0; border-top: 1px solid #eae5d9; padding-top: 14px;">
        Si el botón no funciona, copia este enlace en tu navegador:<br />
        <a href="${safeUrl}" style="color: #1b4d89;">${safeUrl}</a>
      </p>
    </div>
  `.trim();

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: `${payload.inviterName} te invitó a «${payload.documentTitle || "un archivo"}» en Tinta`,
        html,
      }),
    });
    if (!res.ok) return { sent: false, reason: "failed" };
    return { sent: true };
  } catch {
    return { sent: false, reason: "failed" };
  }
}
