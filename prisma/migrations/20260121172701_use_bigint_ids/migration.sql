/*
  Warnings:

  - The primary key for the `Account` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `Listing` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The `id` column on the `Listing` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The primary key for the `User` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - A unique constraint covering the columns `[publicId]` on the table `Listing` will be added. If there are existing duplicate values, this will fail.

  T59:
  - Dropping and recreating SERIAL `Account.id` as BIGINT IDENTITY
  - Dropping and recreating UUID `Listing.id` as BIGINT IDENTITY
    - UUID role moved to `Listing.publicId` UUID (now using v7, not v4)
  - Dropping and recreating SERIAL `User.id` as BIGINT IDENTITY

*/
-- DropForeignKey
ALTER TABLE "Account" DROP CONSTRAINT "Account_userId_fkey";

-- DropForeignKey
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_authorId_fkey";

-- AlterTable
ALTER TABLE "Account" DROP CONSTRAINT "Account_pkey",
  DROP COLUMN "id",
  ADD COLUMN "id" BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
  ALTER COLUMN "userId" SET DATA TYPE BIGINT,
  ADD CONSTRAINT "Account_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "Listing" DROP CONSTRAINT "Listing_pkey",
  DROP COLUMN "id",
  ADD COLUMN "id" BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
  ADD COLUMN "publicId" UUID NOT NULL DEFAULT uuidv7(),
  ALTER COLUMN "authorId" SET DATA TYPE BIGINT,
  ADD CONSTRAINT "Listing_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "User" DROP CONSTRAINT "User_pkey",
  DROP COLUMN "id",
  ADD COLUMN "id" BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
  ADD CONSTRAINT "User_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE UNIQUE INDEX "Listing_publicId_key" ON "Listing"("publicId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
