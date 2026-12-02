CREATE TYPE "Role" AS ENUM ('user', 'admin');
CREATE TABLE "User" ("id" SERIAL PRIMARY KEY, "email" TEXT NOT NULL, "name" TEXT NOT NULL, "role" "Role" NOT NULL DEFAULT 'user', "passwordHash" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE TABLE "Game" ("id" SERIAL PRIMARY KEY, "title" TEXT NOT NULL, "description" TEXT NOT NULL);
CREATE UNIQUE INDEX "Game_title_key" ON "Game"("title");
CREATE TABLE "Mod" ("id" SERIAL PRIMARY KEY, "title" TEXT NOT NULL, "description" TEXT NOT NULL, "authorId" INTEGER NOT NULL, "gameId" INTEGER NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "Mod_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
CONSTRAINT "Mod_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE);
CREATE INDEX "Mod_gameId_createdAt_idx" ON "Mod"("gameId", "createdAt");
CREATE INDEX "Mod_authorId_idx" ON "Mod"("authorId");
CREATE TABLE "Release" ("id" SERIAL PRIMARY KEY, "modId" INTEGER NOT NULL, "version" TEXT NOT NULL, "downloadUrl" TEXT NOT NULL, "changelog" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "Release_modId_fkey" FOREIGN KEY ("modId") REFERENCES "Mod"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE UNIQUE INDEX "Release_modId_version_key" ON "Release"("modId", "version");
