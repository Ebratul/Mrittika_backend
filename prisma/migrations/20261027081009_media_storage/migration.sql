/*
  Warnings:

  - You are about to drop the column `publicId` on the `GalleryImage` table. All the data in the column will be lost.
  - You are about to drop the column `url` on the `GalleryImage` table. All the data in the column will be lost.
  - You are about to drop the column `imagePublicId` on the `HeroSlide` table. All the data in the column will be lost.
  - You are about to drop the column `imageUrl` on the `HeroSlide` table. All the data in the column will be lost.
  - You are about to drop the column `publicId` on the `ProductImage` table. All the data in the column will be lost.
  - You are about to drop the column `url` on the `ProductImage` table. All the data in the column will be lost.
  - Added the required column `height` to the `GalleryImage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storageKey` to the `GalleryImage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `width` to the `GalleryImage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `height` to the `ProductImage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `storageKey` to the `ProductImage` table without a default value. This is not possible if the table is not empty.
  - Added the required column `width` to the `ProductImage` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "GalleryImage" DROP COLUMN "publicId",
DROP COLUMN "url",
ADD COLUMN     "height" INTEGER NOT NULL,
ADD COLUMN     "storageKey" TEXT NOT NULL,
ADD COLUMN     "width" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "HeroSlide" DROP COLUMN "imagePublicId",
DROP COLUMN "imageUrl",
ADD COLUMN     "imageHeight" INTEGER,
ADD COLUMN     "imageKey" TEXT,
ADD COLUMN     "imageWidth" INTEGER;

-- AlterTable
ALTER TABLE "ProductImage" DROP COLUMN "publicId",
DROP COLUMN "url",
ADD COLUMN     "height" INTEGER NOT NULL,
ADD COLUMN     "storageKey" TEXT NOT NULL,
ADD COLUMN     "width" INTEGER NOT NULL;

ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_size_check" CHECK ("width" > 0 AND "height" > 0);
ALTER TABLE "GalleryImage" ADD CONSTRAINT "GalleryImage_size_check" CHECK ("width" > 0 AND "height" > 0);
ALTER TABLE "HeroSlide" ADD CONSTRAINT "HeroSlide_image_check" CHECK (
  ("imageKey" IS NULL AND "imageWidth" IS NULL AND "imageHeight" IS NULL)
  OR ("imageKey" IS NOT NULL AND "imageWidth" > 0 AND "imageHeight" > 0)
);
