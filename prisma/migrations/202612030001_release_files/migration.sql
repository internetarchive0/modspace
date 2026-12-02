ALTER TABLE "Release" ADD COLUMN "fileName" TEXT;
ALTER TABLE "Release" ADD COLUMN "fileSize" INTEGER;
ALTER TABLE "Release" ADD CONSTRAINT "Release_fileSize_check" CHECK ("fileSize" IS NULL OR "fileSize" BETWEEN 1 AND 52428800);
