import express from "express";
import { prisma } from "../prisma-client";

const router = express.Router();

router.get("/:vanityId", async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { vanityId: req.params.vanityId },
    include: {
      pfp: true,
      // TODO: remove magic number, add pagination
      listings: {
        where: { isPublished: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });
  if (!user) {
    // TODO: add "user not found" page
    res.status(404).json({ error: "User not found" });
    return;
  }

  let pfpImgSrc: string;
  const pfpSources = [];
  if (user.pfp) {
    pfpImgSrc = `${user.pfp.path}.png`;
    pfpSources.push(
      { mimeType: "image/avif", srcset: `${user.pfp.path}.avif` },
      { mimeType: "image/webp", srcset: `${user.pfp.path}.webp` },
    );
  } else {
    pfpImgSrc = "/static/default-pfp.png";
  }
  res.render("view-user", { user, pfpImgSrc, pfpSources, listings: user.listings });
});

export default router;
