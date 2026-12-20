-- CreateEnum
CREATE TYPE "ProductImageStatus" AS ENUM ('PENDING', 'READY');

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "storageKey" VARCHAR(200) NOT NULL,
    "status" "ProductImageStatus" NOT NULL DEFAULT 'PENDING',
    "contentType" VARCHAR(50) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductImage_storageKey_key" ON "ProductImage"("storageKey");

-- CreateIndex
CREATE INDEX "ProductImage_productId_status_position_idx" ON "ProductImage"("productId", "status", "position");

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ProductImage: bounded sizes, non-negative position, content type allowlist,
-- non-blank key, dimensions set together.
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_sizeBytes_positive_check" CHECK ("sizeBytes" > 0);
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_position_nonnegative_check" CHECK ("position" >= 0);
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_dimensions_positive_check" CHECK (("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0));
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_contentType_allowlist_check" CHECK ("contentType" IN ('image/jpeg', 'image/png', 'image/webp'));
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_storageKey_not_blank_check" CHECK (btrim("storageKey") <> '');
