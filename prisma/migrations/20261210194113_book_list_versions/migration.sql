-- CreateTable
CREATE TABLE "BookListVersion" (
    "id" SERIAL NOT NULL,
    "coupsDeCoeurId" INTEGER,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "snapshot" JSONB NOT NULL,
    "finalizedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookListVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookListVersion_coupsDeCoeurId_createdAt_idx" ON "BookListVersion"("coupsDeCoeurId", "createdAt");

-- AddForeignKey
ALTER TABLE "BookListVersion" ADD CONSTRAINT "BookListVersion_coupsDeCoeurId_fkey" FOREIGN KEY ("coupsDeCoeurId") REFERENCES "CoupsDeCoeur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookListVersion" ADD CONSTRAINT "BookListVersion_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
