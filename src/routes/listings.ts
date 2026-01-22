import express from "express";
import multer from "multer";
import path from "path";
import { prisma } from "../prisma-client";
import * as z from "zod";

const router = express.Router();

// TODO: remove magic numbers
function isValidTitle(input: string): boolean {
  const byteLength = Buffer.byteLength(input, "utf8");
  return 0 < byteLength && byteLength <= 256;
}

function isValidDescription(input: string): boolean {
  const byteLength = Buffer.byteLength(input, "utf8");
  return byteLength <= 4096;
}

// TODO: probably put an upper bound on price
function isValidPrice(input: string): boolean {
  return /^[0-9]+(?:\.[0-9]{0,2})?$/.test(input);
}

const acceptedCurrencies = new Set(["GHS", "NGN"]);
function isValidCurrency(input: string): boolean {
  return acceptedCurrencies.has(input.toUpperCase());
}

const CreateListingBodySchema = z.object({
  title: z.string(),
  description: z.string(),
  price: z.string().optional(),
  currency: z.string().optional(),
});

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

router.route("/create")
  .get((_req, res) => {
    res.render("draft-listing");
  })
  .post(upload.none(), async (req, res) => {
    // Refuse listing if there is no login session.
    // Instead, redirect to the login page, with a redirect back to the current page.
    if (!req.session.userId) {
      res.redirect(303, `/sign-in?redirect=${encodeURIComponent(req.url)}`);
      return;
    }

    const result = CreateListingBodySchema.safeParse(req.body);
    if (!result.success) {
      console.error(result.error);
      res.status(400).json({
        err: 2,
        msg: "Invalid request body",
      });
      return;
    }

    const { title, description, price, currency } = result.data;

    // TODO: remove magic numbers!!!
    if (!isValidTitle(title)) {
      console.warn(`Create listing failed: invalid title: ${title}`);
      res.status(422).json({
        err: 11,
        msg: "Invalid title",
      });
      return;
    }

    if (!isValidDescription(description)) {
      console.warn(`Create listing failed: invalid description: ${description}`);
      res.status(422).json({
        err: 12,
        msg: "Invalid description",
      });
      return;
    }

    let savedPrice: number | null;
    let savedCurrency: string | null;
    if (price) {
      if (!isValidPrice(price)) {
        console.warn(`Create listing failed: invalid price: ${price}`);
        res.status(422).json({
          err: 13,
          msg: "Invalid price",
        });
        return;
      }

      if (!currency || !isValidCurrency(currency)) {
        const repr = currency ?? "undefined";
        console.warn(`Create listing failed: invalid currency: ${repr}`);
        res.status(422).json({
          err: 14,
          msg: "Invalid currency",
        });
        return;
      }

      savedPrice = parseFloat(price);
      savedCurrency = currency;
    }
    else {
      savedPrice = null;
      savedCurrency = null;
    }

    const newListing = await prisma.listing.create({
      data: {
        title,
        description,
        price: savedPrice,
        currency: savedCurrency,
        authorId: BigInt(req.session.userId),
      },
    });

    res.redirect(303, `/listings/${newListing.publicId}`);
  });

router.route("/:publicId")
  .get(async (req, res) => {
    const listing = await prisma.listing.findUnique({
      where: { publicId: req.params.publicId },
      include: { author: { select: { vanityId: true, displayName: true } } },
    });
    if (listing) {
      res.render("view-listing", { listing });
      return;
    } else {
      res.status(404).end();
    }
  });

export default router;
