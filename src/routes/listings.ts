import express from "express";
import multer from "multer";
import path from "path";
import * as z from "zod";

import { prisma } from "../prisma-client";
import { deleteRasterUploadFile, saveListingRaster } from "./uploads";
import type { ListingRaster } from "../../generated/prisma_client/browser";
import { getSupportedCurrencies } from "../services/currency";

const MAX_NUM_IMAGES_PER_LISTING = 10;
const MAX_IMAGE_SIZE_MiB = 10;
const MAX_IMAGE_SIZE = MAX_IMAGE_SIZE_MiB * (1024 ** 2);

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

function isValidCurrency(input: string): boolean {
  return getSupportedCurrencies().includes(input);
}

const CreateListingBodySchema = z.object({
  subcategoryCode: z.string(),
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
    files: MAX_NUM_IMAGES_PER_LISTING,
    fileSize: MAX_IMAGE_SIZE,
  },
});

const validateDraft = (req: express.Request, res: express.Response) => {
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
  return {
    subcategoryCode: result.data.subcategoryCode,
    title,
    description,
    price: savedPrice,
    currency: savedCurrency,
  };
};


function ensureLogin(req: express.Request, res: express.Response): asserts req is { session: { userId: string } } & express.Request {
  // If there is no login session, redirect to the login page, with a redirect back to the current page.
  if (!req.session.userId) {
    res.redirect(303, `/sign-in?redirect=${encodeURIComponent(req.url)}`);
    throw new Error;
  }
}


const createListing = async (req: express.Request, res: express.Response, publish: boolean) => {
  try { ensureLogin(req, res); } catch { return; }

  const validFields = validateDraft(req, res);
  if (!validFields) { return; }

  const newListing = await prisma.listing.create({
    data: {
      ...validFields,
      authorId: BigInt(req.session.userId),
      isPublished: publish,
    },
  });

  const rasterPaths: string[] = [];
  if (req.files && req.files instanceof Array) {
    // TODO: handle failures gracefully e.g. if invalid file formats
    for (const file of req.files) {
      rasterPaths.push(await saveListingRaster(file.path));
    }
    // TODO: delete saved files if this fails!
    await prisma.$transaction(
      rasterPaths.map((path, index) => prisma.rasterUpload.create({
        data: {
          path,
          uploaderId: newListing.authorId,
          listingRasters: {
            create: [{
              displayPriority: index,
              listingId: newListing.id,
            }],
          },
        },
      })),
    );
  }

  return newListing;
};


async function getListingIfAuthorized(req: express.Request<{ publicId: string }>, res: express.Response) {
  const listing = await prisma.listing.findUnique({
    where: { publicId: req.params.publicId },
    include: {
      author: { select: { vanityId: true, displayName: true } },
      listingRasters: { include: { raster: true } },
    },
  });
  // Refuse if listing does not exist or should not be accessible to the current account.
  if (!listing || req.session.userId !== listing.authorId.toString()) {
    res.status(404).end();
    return;
  }
  return listing;
}


function getImagePathsToDelete(body: unknown) {
  // Extract any string-valued fields whose names start with "delete-img"
  // to get a list of images to delete, if any.
  return z.record(z.any(), z.any())
    .transform((record) => Object.keys(record).reduce<string[]>((accumulator, key) => {
      const keyResult = z.string().safeParse(key);
      if (keyResult.success && keyResult.data.startsWith("delete-img-")) {
        const valueResult = z.string().safeParse(record[key]);
        if (valueResult.success) { accumulator.push(valueResult.data); }
      }
      return accumulator;
    }, []))
    .parse(body);
}

async function dbDeleteListingRasters(userId: string, paths: string[]) {
  const dbDeleteListingRasters = prisma.listingRaster.deleteMany({
    where: { raster: { path: { in: paths } } },
  });
  // TODO: it's conceivable that the same image could be reused in multiple places in the future.
  // In that case, do NOT naively delete the images here, unless they aren't used anywhere else.
  const rasterUploadsLookupOptions = {
    where: {
      uploaderId: BigInt(userId),
      path: { in: paths },
    },
  };
  const dbGetRasterUploads = prisma.rasterUpload.findMany(rasterUploadsLookupOptions);
  const dbDeleteRasterUploads = prisma.rasterUpload.deleteMany(rasterUploadsLookupOptions);
  return await prisma.$transaction([
    dbDeleteListingRasters,
    dbGetRasterUploads,
    dbDeleteRasterUploads,
  ]);
}

function getDisplayPriorityUpdates(images: ListingRaster[]) {
  return images
    .map((image, index) => (
      index !== image.displayPriority
        ? prisma.listingRaster.update({
          where: { listingId_rasterId: { listingId: image.listingId, rasterId: image.rasterId } },
          data: { displayPriority: index },
        })
        : null))
    .filter(e => e !== null);
}

const updateListing = async (req: express.Request<{ publicId: string }>, res: express.Response, publish: boolean) => {
  try { ensureLogin(req, res); } catch { return; }
  const listing = await getListingIfAuthorized(req, res);
  if (!listing) { return; }

  const imagePathsToDelete = getImagePathsToDelete(req.body);
  if (imagePathsToDelete.length) {
    const [, uploads] = await dbDeleteListingRasters(req.session.userId, imagePathsToDelete);
    uploads.forEach((upload) => { deleteRasterUploadFile(upload.path); });
  }

  const remainingImages = await prisma.listingRaster.findMany({
    where: { listing: { publicId: req.params.publicId } },
  });

  // Reorder any remaining images, if there are any changes to make.
  // TODO: Currently, using Prisma, there's no non-raw way to update multiple rows
  // with different data in one query; instead, use a list of updates.
  const imagePriorityUpdates = getDisplayPriorityUpdates(remainingImages);
  if (imagePriorityUpdates.length) {
    await prisma.$transaction(imagePriorityUpdates);
  }

  // Fail if there are too many new images uploaded.
  const maxNewImageUploads = MAX_NUM_IMAGES_PER_LISTING - remainingImages.length;

  if (req.files && req.files instanceof Array && req.files.length > maxNewImageUploads) {
    res.status(413).json({
      err: 1003,
      msg: `Too many new images: max ${MAX_NUM_IMAGES_PER_LISTING.toString()} images total`,
    });
    return;
  }

  const validFields = validateDraft(req, res);
  if (!validFields) { return; }

  const updatedListing = await prisma.listing.update({
    where: { id: listing.id },
    data: {
      ...validFields,
      isPublished: publish,
    },
  });

  const newRasterPaths: string[] = [];
  if (req.files && req.files instanceof Array) {
    // TODO: handle failures gracefully e.g. if invalid file formats
    for (const file of req.files) {
      newRasterPaths.push(await saveListingRaster(file.path));
    }
    // TODO: delete saved files if this fails!
    await prisma.$transaction(
      newRasterPaths.map((path, index) => prisma.rasterUpload.create({
        data: {
          path,
          uploaderId: updatedListing.authorId,
          listingRasters: {
            create: [{
              // TODO: allow users to customize and manually reorder images
              displayPriority: remainingImages.length + index,
              listingId: updatedListing.id,
            }],
          },
        },
      })),
    );
  }

  return updatedListing;
};


function fallback500Error(res: express.Response) {
  if (!res.headersSent) {
    console.error("No response sent! Falling back to 500");
    res.status(500).end();
  }
}


const multerErrorHandler: express.ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT") {
      res.status(413).json({
        err: 1001,
        msg: `Too many files: max ${MAX_NUM_IMAGES_PER_LISTING.toString()} files`,
      });
      return;
    } else if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        err: 1002,
        msg: `File too large: max ${MAX_IMAGE_SIZE_MiB.toString()} MiB per file`,
      });
      return;
    }
  }
  next(err);
};


const NewListingCategorySelectionBodySchema = z.object({ subcategory: z.string() });
router.route("/create")
  .get(async (req, res) => {
    try { ensureLogin(req, res); } catch { return; }
    const categories = await prisma.listingCategory.findMany({ include: { subcategories: true } });
    res.render("new-listing-category-selection", { categories });
  })
  .post((req, res) => {
    const result = NewListingCategorySelectionBodySchema.safeParse(req.body);
    if (!result.success) {
      console.error(result.error);
      res.status(400).json({
        err: 2,
        msg: "Invalid request body",
      });
      return;
    }

    res.redirect(`/listings/create/${result.data.subcategory}`);
  });


router.get("/create/:subcategoryCode", (req, res) => {
  try { ensureLogin(req, res); } catch { return; }
  res.render("draft-listing", { subcategoryCode: req.params.subcategoryCode });
});

router.post("/save",
  upload.any(),
  (async (req, res) => {
    const newListing = await createListing(req, res, true);

    if (newListing) {
      res.redirect(303, `/listings/${newListing.publicId}`);
    }
    fallback500Error(res);
  }) satisfies express.RequestHandler,
  multerErrorHandler,
);

router.post("/save-draft",
  upload.any(),
  (async (req, res) => {
    const newListing = await createListing(req, res, false);

    if (newListing) {
      res.redirect(303, `/listings/drafts/${newListing.publicId}`);
    }
    fallback500Error(res);
  }) satisfies express.RequestHandler,
  multerErrorHandler,
);


router.get("/edit/:publicId", async (req, res) => {
  try { ensureLogin(req, res); } catch { return; }
  const listing = await getListingIfAuthorized(req, res);
  if (!listing) { return; }

  const imagePathSets = listing.listingRasters.map((listingRaster) => ({
    basePath: listingRaster.raster.path,
    imgSrc: `${listingRaster.raster.path}.png`,
    pictureSources: [
      { mimeType: "image/avif", srcset: `${listingRaster.raster.path}.avif` },
      { mimeType: "image/webp", srcset: `${listingRaster.raster.path}.webp` },
    ],
  }));
  res.render("draft-listing", { existingListing: listing, imagePathSets });
});

router.post("/save/:publicId",
  upload.any(),
  (async (req, res) => {
    const updatedListing = await updateListing(req, res, true);

    if (updatedListing) {
      res.redirect(303, `/listings/${updatedListing.publicId}`);
    }
    fallback500Error(res);
    if (!res.headersSent) { res.status(500).end(); }
  }) satisfies express.RequestHandler<{ publicId: string }>,
  multerErrorHandler,
);

router.post("/save-draft/:publicId",
  upload.any(),
  (async (req, res) => {
    const updatedListing = await updateListing(req, res, false);

    if (updatedListing) {
      res.redirect(303, `/listings/${updatedListing.publicId}`);
    }
    fallback500Error(res);
    if (!res.headersSent) { res.status(500).end(); }
  }) satisfies express.RequestHandler<{ publicId: string }>,
  multerErrorHandler,
);


router.route("/:publicId")
  .get(async (req, res) => {
    const listing = await prisma.listing.findUnique({
      where: { publicId: req.params.publicId },
      include: {
        author: true,
        listingRasters: { include: { raster: true } },
      },
    });
    if (listing) {
      const isOwnListing = req.session.userId === listing.author.id.toString();
      const imagePathSets = listing.listingRasters.map((listingRaster) => ({
        imgSrc: `${listingRaster.raster.path}.png`,
        pictureSources: [
          { mimeType: "image/avif", srcset: `${listingRaster.raster.path}.avif` },
          { mimeType: "image/webp", srcset: `${listingRaster.raster.path}.webp` },
        ],
      }));
      res.render("view-listing", { listing, isOwnListing, imagePathSets });
      return;
    } else {
      res.status(404).end();
    }
  });

export default router;
