-- CreateTable
CREATE TABLE "RasterUpload" (
    "id" BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploaderId" BIGINT NOT NULL,

    CONSTRAINT "RasterUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingRaster" (
    "listingId" BIGINT NOT NULL,
    "rasterId" BIGINT NOT NULL,
    "displayPriority" INTEGER NOT NULL,

    CONSTRAINT "ListingRaster_pkey" PRIMARY KEY ("listingId","rasterId")
);

-- AddForeignKey
ALTER TABLE "RasterUpload" ADD CONSTRAINT "RasterUpload_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingRaster" ADD CONSTRAINT "ListingRaster_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingRaster" ADD CONSTRAINT "ListingRaster_rasterId_fkey" FOREIGN KEY ("rasterId") REFERENCES "RasterUpload"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
