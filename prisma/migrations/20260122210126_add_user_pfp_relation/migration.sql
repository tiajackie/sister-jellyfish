/*
  Warnings:

  - A unique constraint covering the columns `[pfpId]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "pfpId" BIGINT;

-- CreateIndex
CREATE UNIQUE INDEX "User_pfpId_key" ON "User"("pfpId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_pfpId_fkey" FOREIGN KEY ("pfpId") REFERENCES "RasterUpload"("id") ON DELETE SET NULL ON UPDATE CASCADE;
