import "server-only";

/**
 * Sends the sign-in code. Uses Resend when RESEND_API_KEY is set; otherwise
 * prints the code to the server log so local development needs no email setup.
 */
export async function sendLoginCode(email: string, code: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`\n[mindchunk] sign-in code for ${email}: ${code}\n`);
    return;
  }
  const from = process.env.EMAIL_FROM ?? "Mindchunk <onboarding@resend.dev>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: `Your sign-in code: ${code}`,
      text: `Your code is ${code}. It expires in 10 minutes.\n\nIf you didn't ask for it, ignore this email.`,
      html: `<div style="font-family:system-ui,sans-serif;padding:24px">
        <p style="color:#666">Your sign-in code</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:8px 0">${code}</p>
        <p style="color:#999;font-size:13px">It expires in 10 minutes. If you didn't ask for it, ignore this email.</p>
      </div>`,
    }),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text()}`);
}
