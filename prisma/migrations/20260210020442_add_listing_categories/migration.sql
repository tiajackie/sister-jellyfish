-- CreateTable
CREATE TABLE "ListingCategory" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "ListingCategory_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "ListingSubcategory" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "parentCode" TEXT NOT NULL,

    CONSTRAINT "ListingSubcategory_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListingCategory_label_key" ON "ListingCategory"("label");

-- AddForeignKey
ALTER TABLE "ListingSubcategory" ADD CONSTRAINT "ListingSubcategory_parentCode_fkey" FOREIGN KEY ("parentCode") REFERENCES "ListingCategory"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
