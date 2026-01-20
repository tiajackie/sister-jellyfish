import crypto from "node:crypto";
import * as z from "zod";
import env from "../env";

const secret = env.SIGNUP_TOKEN_SECRET;
const linkValidTimeMinutes = 15;

const EmailVerificationPayloadSchema = z.object({
  email: z.string(),
  createdAt: z.number(),
});

type EmailVerificationPayload = z.infer<typeof EmailVerificationPayloadSchema>;

function createToken(email: string): string {
  const payload: EmailVerificationPayload = {
    email,
    createdAt: Date.now(),
  };

  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("base64url");

  return `${data}.${signature}`;
}

function decodeTokenPayload(data: string): EmailVerificationPayload | null {
  try {
    const jsonParseResult: unknown = JSON.parse(Buffer.from(data, "base64url").toString());
    const result = EmailVerificationPayloadSchema.safeParse(jsonParseResult);
    if (result.success) {
      return result.data;
    } else {
      console.error(`Error type-parsing signup token: ${result.error}`);
      return null;
    }
  } catch (err) {
    if (err instanceof SyntaxError) {
      console.error(`Error JSON-parsing signup token: ${err}`);
      return null;
    }
    else {
      console.error("Unknown error while parsing signup token:");
      console.error(err);
      return null;
    }
  }
}

function verifyToken(token: string): EmailVerificationPayload | null {
  // TODO: fortify against timing attacks
  try {
    const parts = token.split(".");
    if (parts.length !== 2) { return null; }
    const data = parts[0];
    const signature = parts[1];
    if (!data || !signature) { return null; }

    // Verify integrity.
    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest("base64url");

    if (!crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature),
    )) {
      return null;
    }

    // Decode payload.
    const payload = decodeTokenPayload(data);
    if (!payload) {
      console.warn(`Failed to decode signup token payload from data: ${data}`);
      return null;
    }

    // Check expiration (15 minutes).
    // TODO: remove magic number
    const age = Date.now() - payload.createdAt;
    if (age > linkValidTimeMinutes * 1000 * 60 || age < 0) {
      console.warn(`Expired signup token used: ${data}`);
      return null;
    }

    return payload;

  } catch (err) {
    console.error("Unknown error while verifying signup token:");
    console.error(err);
    return null;
  }
}

export { createToken, verifyToken, linkValidTimeMinutes };
