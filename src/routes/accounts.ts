import * as argon2 from "argon2";
import express from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import timersPromises from "node:timers/promises";
import * as z from "zod";

import { saveProfilePicture } from "./uploads";
import { prisma } from "../prisma-client";
import { createToken, verifyToken, linkValidTimeMinutes } from "../services/email-tokens";
import { sendVerificationEmail } from "../services/email-verification";
import { Prisma } from "../../generated/prisma_client/client";


// TODO: consider putting this in an env var?
const AFTER_LOGIN_REDIRECT_LOCATION = "/";
const AFTER_LOGOUT_REDIRECT_LOCATION = "/";

async function hashPassword(password: string) {
  // Although this function is just a thin wrapper, use it to ensure that
  // any changes to the hashing (different options etc) remain consistent across calls.
  return await argon2.hash(password);
}

const DUMMY_PASSWORD = "dummy password";
const DUMMY_PASSWORD_HASH = await hashPassword("dummy password that gets hashed");

const router = express.Router();
// Set some generous limits to prevent DOS.
// TODO: remove magic numbers
const upload = multer({
  dest: path.join("/app", "uploads", "temp"),
  limits: {
    fields: 100,
    files: 10,
    fileSize: 10 * (1024 ** 2), // 10 MB
  },
});


function validateEmailAddress(input: string) {
  if (typeof input !== "string" || !input) { return false; }

  if (Buffer.byteLength(input, "utf8") > 254) { return false; }

  // This is a pretty lax regex, although it does NOT allow for IP address domains.
  // In particular, group 1 (local-part) allows:
  // 1. 1-64 of any characters besides whitespace, @, "; OR
  // 2. 1-62 of any characters, enclosed by ""
  // Then, group 2 (domain) allows unlimited chunks of
  // 1-63 alphanumeric or hyphen characters each, separated by dots.
  const emailRegex = /^([^\s@"]{1,64}|".{1,62}")@([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*)$/;
  return emailRegex.test(input);
}

const RegisterBodySchema = z.object({ email: z.string() });

router.route("/sign-up")
  .get((_req, res) => {
    res.render("register-email");
  })
  .post(
    rateLimit({
      windowMs: 5000,
      limit: 1,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      limit: 5,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    async (req, res) => {
      const result = RegisterBodySchema.safeParse(req.body);
      if (!result.success) {
        console.error(result.error);
        res.status(400).json({
          err: 2,
          msg: "Invalid request body",
        });
        return;
      }
      // Validate email address.
      const email = result.data.email;
      if (!validateEmailAddress(email)) {
        res.status(422).json({
          err: 1,
          msg: "Invalid email address",
        });
        return;
      }

      // Attempt to send email, and return result accordingly.
      // Note that this should return success even if the email ends up bouncing.
      // The only time it should error is if there is an internal error when
      // trying to send the email.
      if (await sendVerificationEmail(email, createToken(email))) {
        res.redirect(303, "/accounts/signup-email-sent");
      } else {
        res.status(500).json({
          err: 1,
          msg: "Unknown internal error",
        });
      }
    });


router.get("/signup-email-sent", (_req, res) => {
  res.render("registration-email-sent", { linkValidTimeMinutes });
});


// Account creation page (from verification link in email)

// TODO: remove magic numbers!!!!!!!!!!!!
function isValidPassword(input: string): boolean {
  const byteLength = Buffer.byteLength(input, "utf8");
  return 0 < byteLength && byteLength <= 256;
}

function isValidDisplayName(input: string): boolean {
  const byteLength = Buffer.byteLength(input, "utf8");
  return 0 < byteLength && byteLength <= 128;
}

function isValidVanityId(input: string): boolean {
  return /^[A-Za-z0-9._-]{3,128}$/.test(input);
}

const CreateAccountBodySchema = z.object({
  email: z.string(),
  name: z.string(),
  vanityId: z.string(),
  password: z.string(),
});

const createRateLimiter = rateLimit({
  windowMs: 60 * 1000 * 5, // 5 minutes
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
});

// Debounce post requests
const postCreateRateLimiter = rateLimit({
  windowMs: 5000,
  limit: 1,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.route("/create/:token")
  .get(createRateLimiter, (req, res) => {
    const payload = verifyToken(req.params.token);
    if (!payload) {
      console.warn(`GET with invalid or expired signup token: ${req.params.token}`);
      res.status(404).json({
        err: 1,
        msg: "Invalid or expired token",
      });
      return;
    }

    res.render("create-account", { email: payload.email });
  })
  .post(postCreateRateLimiter, upload.single("profilePicture"), async (req, res) => {
    // Validate token, then validate the inputs.
    const payload = verifyToken(req.params.token);
    if (!payload) {
      console.warn(`POST with invalid or expired signup token: ${req.params.token}`);
      res.status(404).json({
        err: 1,
        msg: "Invalid or expired token",
      });
      return;
    }

    const result = CreateAccountBodySchema.safeParse(req.body);
    if (!result.success) {
      console.error(result.error);
      res.status(400).json({
        err: 2,
        msg: "Invalid request body",
      });
      return;
    }
    const { name: displayName, vanityId, password } = result.data;

    // Ensure the token's email address matches what was submitted in the HTML form.
    // This doesn't really matter that much since the token's email address is used,
    // but a mismatch might suggest client-side tampering.
    if (result.data.email !== payload.email) {
      console.warn(`Email address mismatch between token and form field: ${req.params.token} ; ${result.data.email}`);
      res.status(422).json({
        err: 3,
        msg: "Email address mismatch between token and form field",
      });
      return;
    }

    // TODO: move all error codes into a single unified file
    // TODO: pass field limits etc to Pug templates so they can enforce on the client side

    // At this point, we can be confident the email in the token is valid, since it's
    // very improbable someone found this URL without receiving the link in the email.
    // And if the email was delivered, that means the address must have been valid.

    if (!isValidPassword(password)) {
      console.warn(`Create account failed: invalid password: ${password}`);
      res.status(422).json({
        err: 4,
        msg: "Invalid password",
      });
      return;
    }

    if (!isValidDisplayName(displayName)) {
      console.warn(`Create account failed: invalid display name: ${displayName}`);
      res.status(422).json({
        err: 5,
        msg: "Invalid display name",
      });
      return;
    }

    if (!isValidVanityId(vanityId)) {
      console.warn(`Create account failed: invalid vanity ID: ${vanityId}`);
      res.status(422).json({
        err: 6,
        msg: "Invalid vanity ID",
      });
      return;
    }

    try {
      const passwordHash = await hashPassword(password);
      const newAccount = await prisma.account.create({
        data: {
          email: payload.email,
          passwordHash,
          user: { create: { displayName, vanityId } },
        },
      });
      console.log(`Created new account ID ${newAccount.id.toString()}`);

      // Saving the profile picture is done separately from account creation because this
      // adds a new point of failure, but the pfp is optional.
      // This way, even if saving/setting the pfp fails, the account will still be created.
      if (req.file) {
        const pfpPath = await saveProfilePicture(req.file.path);
        await prisma.user.update({
          where: { id: newAccount.userId },
          data: {
            pfp: {
              create: {
                path: pfpPath,
                uploaderId: newAccount.userId,
              },
            },
          },
        });
      }

      // When logging in, generate a new session to prevent session fixation attacks.
      req.session.regenerate((err) => {
        if (!err) {
          req.session.accountId = newAccount.id.toString();
          req.session.userId = newAccount.userId.toString();
          res.redirect(303, AFTER_LOGIN_REDIRECT_LOCATION);
        } else {
          console.error(err);
          res.status(500).json({
            err: -1,
            msg: "Unknown error",
          });
        }
      });

      return;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          console.warn(`Unique constraint violation when creating new account with email ${payload.email}`);
          res.status(409).json({
            err: 7,
            msg: "Account already exists",
          });
          return;
        }
      }
      console.error("Unknown error when hashing password or creating account:");
      console.error(err);
      res.status(500).json({
        err: -1,
        msg: "Unknown error",
      });
    }
  });

// Login page

const LoginBodySchema = z.object({
  email: z.string(),
  password: z.string(),
});

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (_req, res) => res.locals["success"] === true,
});

router.route("/sign-in")
  .get((req, res) => {
    // If already logged in, redirect to normal post-login page.
    if (req.session.accountId) {
      const redirectParam = req.query["redirect"];
      const redirectLocation = typeof redirectParam === "string" && redirectParam ? redirectParam : AFTER_LOGIN_REDIRECT_LOCATION;
      res.redirect(303, redirectLocation);
      return;
    }
    res.render("login");
  })
  .post(loginRateLimiter, async (req, res) => {
    // If already logged in, reject transparently without checking credentials;
    // if the user wants to log out and log into another account, this must be done explicitly.
    if (req.session.accountId) {
      res.status(400).json({
        err: 3,
        msg: "Already logged in",
      });
      return;
    }

    const result = LoginBodySchema.safeParse(req.body);
    if (!result.success) {
      console.error(result.error);
      res.status(400).json({
        err: 1,
        msg: "Invalid request body",
      });
      return;
    }
    const { email, password } = result.data;

    // Ensure an appropriate amount of information was received.
    // It's ok not to protect against timing attacks here, since it's intended to
    // transparently say, "this request was invalid."
    if (!email || !password) {
      res.status(422).json({
        err: 2,
        msg: "Missing credentials",
      });
      return;
    }

    // In a number of cases, the request is already known to fail regardless of the output
    // from the verification function (e.g. if input validation fails),
    // but to prevent timing attacks, everything should run normally,
    // as if the result were not already known.
    let forceFailure = false;

    // If the password is of an invalid length or type, use a dummy password instead.
    // Note that the verification function should run regardless,
    // but switching to a dummy password prevents manipulation (e.g. DoS from
    // extremely long inputs).
    const forceDummyPassword = !isValidPassword(password);
    forceFailure ||= forceDummyPassword;
    const passwordToVerify = forceDummyPassword ? DUMMY_PASSWORD : password;

    // Note that the verification function should run regardless of whether the account exists.
    const account = await prisma.account.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, userId: true },
    });
    forceFailure ||= !account;
    const passwordHashToUse = account ? account.passwordHash : DUMMY_PASSWORD_HASH;

    // Add a short random delay to mitigate timing attacks.
    // TODO: remove magic number
    const delay = crypto.randomInt(50);
    await timersPromises.setTimeout(delay);
    let passwordVerified = false;
    try {
      if (await argon2.verify(passwordHashToUse, passwordToVerify)) {
        passwordVerified = true;
      }
    } catch (err) {
      console.error("Unknown error when verifying password at login:");
      console.error(err);
      res.status(500).json({
        err: -1,
        msg: "Unknown error",
      });
      return;
    }

    // Remember to check whether the request is known to fail,
    // as well as whether the password verified!
    if (account && !forceFailure && passwordVerified) {
      // Pass this to tell the rate limiter not to count this attempt, since the login was valid.
      // Note that this is done even if the server encounters an error beyond this point.
      res.locals["success"] = true;

      // TODO: should we ensure the user is not already logged in first?
      // When logging in, generate a new session to prevent session fixation attacks.
      req.session.regenerate((err) => {
        if (!err) {
          req.session.accountId = account.id.toString();
          req.session.userId = account.userId.toString();
          const redirectParam = req.query["redirect"];
          const redirectLocation = typeof redirectParam === "string" && redirectParam ? redirectParam : AFTER_LOGIN_REDIRECT_LOCATION;
          res.redirect(303, redirectLocation);
        } else {
          console.error(err);
          res.status(500).json({
            err: -1,
            msg: "Unknown error",
          });
        }
      });
    } else {
      res.json({
        err: 4,
        msg: "Invalid login credentials",
      });
    }
  });

router.route("/sign-out")
  .post((req, res) => {
    const secFetchSite = req.headers["sec-fetch-site"];
    if (secFetchSite === "same-origin" || secFetchSite === "same-site") {
      // When logging out, generate a new session and clear the old one.
      delete req.session.userId;
      delete req.session.accountId;

      req.session.save(function (err) {
        if (err) {
          console.error("Error clearing session at logout:");
          console.error(err);
          res.status(500).json({
            err: -1,
            msg: "Unknown error",
          });
          return;
        }

        req.session.regenerate((err) => {
          if (err) {
            console.error(err);
            console.error("Error regenerating session at logout:");
            res.status(500).json({
              err: -1,
              msg: "Unknown error",
            });
            return;
          }

          // If everything succeeded, redirect to normal logout location.
          res.redirect(303, AFTER_LOGOUT_REDIRECT_LOCATION);
        });
      });
    } else {
      res.status(403).end();
    }
  });

export default router;
