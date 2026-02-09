import compression from "compression";
import cors from "cors";
import express from "express";
import expressSession from "express-session";
import favicon from "serve-favicon";
import path from "path";
import * as z from "zod";

import { PrismaSessionStore } from "@quixo3/prisma-session-store";

import env from "./env";
import { prisma } from "./prisma-client";
import accountsRouter from "./routes/accounts";
import listingsRouter from "./routes/listings";
import uploadsRouter from "./routes/uploads";
import usersRouter from "./routes/users";
import { createCsrfToken, verifyCsrfToken } from "./services/csrf-tokens";
import { getCurrencyName, getCurrencySymbol, getSupportedCurrencies } from "./services/currency";


const app = express();
app.use(cors({ origin: env.ALLOWED_ORIGINS }));
app.use(favicon(path.join(import.meta.dirname, "static", "favicon.ico")));
app.use("/static", express.static("src/static/public"));
app.use(compression());

// Express session setup
// TODO: customize session settings
app.use(
  expressSession({
    cookie: {
      maxAge: 7 * 24 * 60 * 60 * 1000,
      sameSite: "lax",
    },
    secret: env.SESSION_SECRET,
    resave: true,
    saveUninitialized: true,
    store: new PrismaSessionStore(
      prisma,
      {
        checkPeriod: 5 * 60 * 1000,
      },
    ),
  }),
);

// Declare custom session data fields.
// These IDs are actually saved in the DB as int64, but
// using bigint here causes a lot of pain when serializing (e.g. the session store
// serializes when saving to DB as a JSON string, and express-session itself uses a
// hash of the JSON string to check for changes).
// Converting them to strings means some type casting, but is probably less annoying.
declare module "express-session" {
  interface SessionData {
    accountId: string,
    userId: string,
  }
}

// When rendering any page:
// Include title suffix.
app.locals["websiteTitleSuffix"] = " — sister-jellyfish";
// Parse URL-encoded bodies by default.
app.use(express.urlencoded());
// Include (GET) or check (POST) CSRF tokens.
const CsrfTokenRequestBodySchema = z.object({ csrfToken: z.string() });
app.use((req, res, next) => {
  if (req.method === "GET") {
    res.locals["csrfToken"] = createCsrfToken(req.sessionID);
  } else if (req.method === "POST") {
    let csrfToken: string | undefined;
    // Accept CSRF token in either query params or body.
    if (typeof req.query["csrfToken"] === "string") {
      csrfToken = req.query["csrfToken"];
    } else {
      const result = CsrfTokenRequestBodySchema.safeParse(req.body);
      if (result.success) {
        csrfToken = result.data.csrfToken;
      }
    }

    if (csrfToken && verifyCsrfToken(csrfToken, req.sessionID)) {
      next();
      return;
    }

    console.warn("POST with no or invalid CSRF token");
    res.status(403).json({
      err: 999,
      msg: "Invalid CSRF token",
    });
    return;
  }

  next();
});
// Check whether the client is signed in.
app.use((req, res, next) => {
  res.locals["isSignedIn"] = !!req.session.accountId;
  next();
});
// Include common rendering utilities.
app.locals["getCurrencySymbol"] = getCurrencySymbol;
app.locals["getCurrencyName"] = getCurrencyName;
app.locals["getSupportedCurrencies"] = getSupportedCurrencies;

app.set("views", "src/views");
app.set("view engine", "pug");

app.get("/", async (_req, res) => {
  try {
    const listings = await prisma.listing.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: "desc" },
      // TODO: remove magic number
      take: 20,
      include: { author: { select: { vanityId: true, displayName: true } } },
    });
    res.render("listings-index", { listings });
  } catch (error) {
    // TODO: handle PROPERLY
    console.log(error);
    res.json("Sorry!");
  }
});


app.use("/listings", listingsRouter);
app.use("/accounts", accountsRouter);
app.use("/uploads", uploadsRouter);
app.use("/users", usersRouter);


const PORT = 3000;
app.listen(PORT, () => { console.log(`Server running on port ${PORT.toString()}`); });
