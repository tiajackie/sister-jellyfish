import env from "../env";
import { sendEmail } from "./emails";

// TODO: consider adding to env var
// TODO: put the correct domain
const FROM_ADDRESS = "noreply@sister-jellyfish.example";

/**
 *  Returns true if sent successfully, false if error when trying to send
 * (e.g. error connecting to email service).
 * This does not include bounced emails; if the email ends up bouncing,
 * this would still return true.
 */
export async function sendVerificationEmail(
  to_address: string,
  token: string,
) {
  const emailContent = getVerificationEmailContent(token);
  return await sendEmail({
    to: to_address,
    from: FROM_ADDRESS,
    text: emailContent.text,
    subject: emailContent.subject,
    html: emailContent.html,
  });
}

function getVerificationEmailContent(token: string) {
  const emailText = `Create your account

Thank you for signing up for an account on sister-jellyfish!
Please use the link below to confirm your email address and create your account.
${env.APP_URL}/accounts/create/${token}

If you did not request to create an account with us, you can safely ignore this email.`;

  return {
    subject: "Create your account",
    // TODO: implement HTML email
    html: emailText,
    text: emailText,
  };
}

// TODO: implement password reset as well, which is basically just re-verifying email
