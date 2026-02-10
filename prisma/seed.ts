import { prisma } from "../src/prisma-client";

// NOTE: when running this outside of the server, you may need to manually set
// POSTGRES_HOST=... before using `npx prisma db seed`,
// since the env vars are set up assuming the code runs on a docker server instance.

// Categories are defined `code: { label, subcategories }`.
type CategorySeed = Record<string, {
  label: string;
  // Subcategories are defined `code: label`.
  subcategories: Record<string, string>
}>;

// Warning: the database entries are keyed off the keys here!
// Since these keys are only internal, avoid changing them unless absolutely necessary.
const categoriesAndSubcategories: CategorySeed = {
  "electronics": {
    label: "electronics",
    subcategories: {
      "computers": "computers",
      "phones": "mobile devices",
      "computer parts": "computer parts",
    },
  },
  "clothing": {
    label: "clothing",
    subcategories: {
      "shoes": "footwear",
      "outerwear": "outerwear",
      "shirts": "shirts",
      "pants": "pants",
    },
  },
  "home": {
    label: "home",
    subcategories: {
      "appliances": "appliances",
      "furniture": "furniture",
      "cookware": "cookware",
    },
  },
};

async function main() {
  for (const [code, { label, subcategories }] of Object.entries(categoriesAndSubcategories)) {
    await prisma.listingCategory.upsert({
      where: { code },
      update: {},
      create: {
        code,
        label,
        subcategories: {
          create: Object.entries(subcategories).map(([subcode, sublabel]) => ({
            code: subcode,
            label: sublabel,
          })),
        },
      },
    });
  }
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (e: unknown) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
