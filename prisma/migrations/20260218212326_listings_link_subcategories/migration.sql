/*
  Warnings:

  - Added the required column `subcategoryCode` to the `Listing` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "subcategoryCode" TEXT NOT NULL;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_subcategoryCode_fkey" FOREIGN KEY ("subcategoryCode") REFERENCES "ListingSubcategory"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
