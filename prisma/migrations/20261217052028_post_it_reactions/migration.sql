-- CreateEnum
CREATE TYPE "PostItReactionKind" AS ENUM ('coeur', 'pouce', 'fete', 'sourire');

-- CreateTable
CREATE TABLE "PostItReaction" (
    "id" SERIAL NOT NULL,
    "postItId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" "PostItReactionKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostItReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PostItReaction_postItId_userId_kind_key" ON "PostItReaction"("postItId", "userId", "kind");

-- AddForeignKey
ALTER TABLE "PostItReaction" ADD CONSTRAINT "PostItReaction_postItId_fkey" FOREIGN KEY ("postItId") REFERENCES "PostIt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostItReaction" ADD CONSTRAINT "PostItReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
