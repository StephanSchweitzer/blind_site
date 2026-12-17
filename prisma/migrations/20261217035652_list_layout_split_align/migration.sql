-- AlterTable
ALTER TABLE "BookListLayout" ADD COLUMN     "descriptionAlign" TEXT NOT NULL DEFAULT 'left',
ADD COLUMN     "splitLongDescriptions" BOOLEAN NOT NULL DEFAULT true;
