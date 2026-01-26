import express from "express";
import path from "path";
import { prisma } from "../prisma-client";
import * as z from "zod";

const router = express.Router();

router.get("/:vanityId", async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { vanityId: req.params.vanityId },
    include: { pfp: true },
  });
  if (!user) {
    // TODO: add "user not found" page
    res.status(404).json({ error: "User not found" });
    return;
  }

  let pfpImgSrc: string;
  const pfpSources = [];
  if (user.pfp) {
    pfpImgSrc = `${user.pfp.path}.avif`;
    pfpSources.push(
      { mimeType: "image/avif", srcset: `${user.pfp.path}.avif` },
      { mimeType: "image/webp", srcset: `${user.pfp.path}.webp` },
    );
  } else {
    pfpImgSrc = "/static/default-pfp.png";
  }
  res.render("view-user", { user, pfpImgSrc, pfpSources });
});

export default router;
