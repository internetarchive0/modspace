ALTER TABLE "Mod" ADD COLUMN "bannerHeight" INTEGER NOT NULL DEFAULT 320;
ALTER TABLE "Mod" ADD CONSTRAINT "Mod_bannerHeight_check" CHECK ("bannerHeight" BETWEEN 280 AND 760);
CREATE TABLE "Comment" (
 "id" SERIAL PRIMARY KEY, "modId" INTEGER NOT NULL, "authorId" INTEGER NOT NULL, "parentId" INTEGER,
 "body" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "deletedAt" TIMESTAMP(3),
 CONSTRAINT "Comment_modId_fkey" FOREIGN KEY ("modId") REFERENCES "Mod"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "Comment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Comment_modId_parentId_createdAt_idx" ON "Comment"("modId", "parentId", "createdAt");
CREATE INDEX "Comment_authorId_idx" ON "Comment"("authorId");
