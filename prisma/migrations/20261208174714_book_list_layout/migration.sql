-- CreateTable
CREATE TABLE "BookListLayout" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "bodySize" INTEGER NOT NULL DEFAULT 11,
    "lineSpacing" INTEGER NOT NULL DEFAULT 132,
    "spaceBeforeGenre" INTEGER NOT NULL DEFAULT 21,
    "spaceAfterGenre" INTEGER NOT NULL DEFAULT 10,
    "spaceBetweenBooks" INTEGER NOT NULL DEFAULT 15,
    "genreSeparator" TEXT NOT NULL DEFAULT 'none',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookListLayout_pkey" PRIMARY KEY ("id")
);
