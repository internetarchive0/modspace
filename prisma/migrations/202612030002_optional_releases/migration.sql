ALTER TABLE "Release" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'main';
ALTER TABLE "Release" ADD COLUMN "title" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Release" ADD CONSTRAINT "Release_category_check" CHECK ("category" IN ('main', 'optional'));
CREATE UNIQUE INDEX "Release_modId_version_category_title_key" ON "Release"("modId", "version", "category", "title");
DROP INDEX "Release_modId_version_key";
