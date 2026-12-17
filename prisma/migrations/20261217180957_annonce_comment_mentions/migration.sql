-- CreateTable
CREATE TABLE "AnnouncementCommentMention" (
    "commentId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "AnnouncementCommentMention_pkey" PRIMARY KEY ("commentId","userId")
);

-- CreateIndex
CREATE INDEX "AnnouncementCommentMention_userId_idx" ON "AnnouncementCommentMention"("userId");

-- AddForeignKey
ALTER TABLE "AnnouncementCommentMention" ADD CONSTRAINT "AnnouncementCommentMention_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "AnnouncementComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementCommentMention" ADD CONSTRAINT "AnnouncementCommentMention_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
