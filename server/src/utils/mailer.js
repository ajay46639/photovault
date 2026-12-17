/**
 * Sends a 6-digit password reset OTP email via Brevo's HTTP API (port-safe on Render free tier).
 * Falls back to logging the OTP in server console during local dev when BREVO_API_KEY is unset.
 */
export async function sendResetOtpEmail(toEmail, otp) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();

  if (!apiKey) {
    console.log(`[DEV MAILER] Password reset OTP for ${toEmail}: ${otp} (expires in 15 minutes)`);
    return { mocked: true };
  }

  if (!senderEmail) {
    throw new Error('BREVO_SENDER_EMAIL is not configured in server environment variables.');
  }

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'PhotoVault', email: senderEmail },
      to: [{ email: toEmail }],
      subject: 'PhotoVault Password Reset Code',
      htmlContent:
        '<p>Your PhotoVault password reset code is: <strong style="font-size:20px;">' +
        otp +
        '</strong></p><p>This code expires in 15 minutes.</p>',
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Brevo email delivery failed (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }

  return resp.json().catch(() => ({ ok: true }));
}

