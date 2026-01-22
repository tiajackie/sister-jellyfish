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

  let pfpSrc: string;
  let pfpSrcset: string;
  if (user.pfp) {
    pfpSrc = `${user.pfp.path}.avif`;
    pfpSrcset = `${user.pfp.path}.avif, ${user.pfp.path}.webp, ${user.pfp.path}.png`;
  } else {
    pfpSrc = "/static/default-pfp.png";
    pfpSrcset = pfpSrc;
  }
  res.render("view-user", { user, pfpSrc, pfpSrcset });
});

export default router;
