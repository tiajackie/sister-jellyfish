import crypto from "node:crypto";
import env from "../env";

// CSRF tokens can be session-wide.
// Per-request tokens can severely impact usability if implemented naively
// (e.g. when navigating back to resubmit a form or opening a new tab),
// and do not provide a significant security advantage except in very niche cases.
// Since one user can have multiple sessions, one session should have exactly one user,
// and sessions can be individually invalidated, it's fine if CSRF tokens are irrevocable
// if each one is bound to an individual session.
// Signing a public session ID with a private secret prevents forgery even if the attacker
// has access to the session ID.
// NOTE: the main caveat is to generate a new CSRF token upon logging in, to prevent
// session injection attacks. But a new session should be generated at login anyway, so this
// is not a problem on the CSRF token side.

function createCsrfToken(sessionId: string) {
  if (!sessionId) { throw new Error("empty session ID"); }
  const randomHex = crypto.randomBytes(64).toString("hex");
  const message = `${sessionId.length.toString()}!${sessionId}!${randomHex.length.toString()}!${randomHex}`;
  const signature = crypto
    .createHmac("sha256", env.CSRF_SECRET)
    .update(message)
    .digest("base64url");

  return `${signature}.${randomHex}`;
}

function verifyCsrfToken(token: string, sessionId: string) {
  const parts = token.split(".");
  if (parts.length !== 2) { return false; }
  const signature = parts[0];
  const randomHex = parts[1];
  if (!signature || !randomHex) { return false; }

  const expectedMessage = `${sessionId.length.toString()}!${sessionId}!${randomHex.length.toString()}!${randomHex}`;
  const expectedSignature = crypto
    .createHmac("sha256", env.CSRF_SECRET)
    .update(expectedMessage)
    .digest("base64url");

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature),
  );
}

export { createCsrfToken, verifyCsrfToken };
