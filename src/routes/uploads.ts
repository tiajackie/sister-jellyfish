import express from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// TODO: this should ideally be very temporary;
// proper storage/distribution should probably use some cloud service
// Storing and distributing files on the server is rather bad idea!
// As a result, the stuff in this file is currently a bit spaghetti and magical.
const imagesDir = path.join("/app", "uploads", "images");
fs.mkdir(imagesDir, { recursive: true }, (err) => {
  // Ignore errors about directories existing
  if (err && err.code !== "EEXIST") {
    throw err;
  }
});

const router = express.Router();

router.get("/images/:fileName", (req, res) => {
  const savedPath = path.join(imagesDir, req.params.fileName);
  res.sendFile(savedPath);
});

export async function saveProfilePicture(imagePath: string) {
  const outputFilename = randomUUID();
  const outputPath = path.join(imagesDir, outputFilename);
  const avifPath = `${outputPath}.avif`;
  // TODO: handle unsupported format error
  // TODO: consider removing redundant file size restriction?
  await sharp(imagePath)
    .resize(256, 256, { fit: "cover" })
    .avif()
    .toFile(avifPath);
  // Save WebP and PNG alternatives for legacy support
  await sharp(avifPath)
    .webp()
    .toFile(`${outputPath}.webp`);
  await sharp(avifPath)
    .png()
    .toFile(`${outputPath}.png`);

  // Delete original file, no longer required
  fs.unlink(imagePath, (err) => {
    if (err) {
      console.error(`Error deleting uploaded file after saving profile picture:\n${err.message}`);
    }
  });
  const outputUrl = `/uploads/images/${outputFilename}`;
  return outputUrl;
}

export async function saveListingRaster(imagePath: string) {
  const outputFilename = randomUUID();
  const outputPath = path.join(imagesDir, outputFilename);
  console.log(`Saving uploaded listing raster to ${outputPath}`);
  const avifPath = `${outputPath}.avif`;
  // TODO: handle unsupported format error
  await sharp(imagePath)
    .avif()
    .toFile(avifPath);
  // Save WebP and PNG alternatives for legacy support
  await sharp(avifPath)
    .webp()
    .toFile(`${outputPath}.webp`);
  await sharp(avifPath)
    .png()
    .toFile(`${outputPath}.png`);

  // Delete original file, no longer required
  fs.unlink(imagePath, (err) => {
    if (err) {
      console.error(`Error deleting uploaded file after saving profile picture:\n${err.message}`);
    }
  });
  const outputUrl = `/uploads/images/${outputFilename}`;
  return outputUrl;
}

// TODO: regularly go through existing files and delete ones not in db
export function deleteRasterUploadFile(publicPath: string) {
  // TODO: this is a very fragile way to do things
  const fsBasePath = path.join(imagesDir, publicPath.replace("/uploads/images/", ""));
  console.log(`Deleting uploaded listing raster at ${fsBasePath}`);
  const actualPaths = [`${fsBasePath}.avif`, `${fsBasePath}.webp`, `${fsBasePath}.png`];
  actualPaths.forEach((actualPath) => {
    fs.unlink(actualPath, (err) => {
      if (err) {
        console.error(`Error deleting uploaded files at ${fsBasePath}:\n${err.message}`);
      }
    });
  });
}

export default router;
