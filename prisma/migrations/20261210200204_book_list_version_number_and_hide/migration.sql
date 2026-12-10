-- Versions finalisées : un numéro par liste (« Version 3 »), et une suppression
-- qui masque sans effacer. Écrite à la main : Prisma ne sait pas remplir le
-- numéro des versions déjà finalisées avant de le rendre obligatoire.

-- AlterTable
ALTER TABLE "BookListVersion" ADD COLUMN "number" INTEGER,
ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "deletedById" INTEGER;

-- Les versions existantes, numérotées dans l'ordre où elles ont été finalisées.
UPDATE "BookListVersion" AS v
SET "number" = n.rn
FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "coupsDeCoeurId" ORDER BY "createdAt", "id") AS rn
    FROM "BookListVersion"
) AS n
WHERE v."id" = n."id";

ALTER TABLE "BookListVersion" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "BookListVersion_coupsDeCoeurId_number_key" ON "BookListVersion"("coupsDeCoeurId", "number");

-- AddForeignKey
ALTER TABLE "BookListVersion" ADD CONSTRAINT "BookListVersion_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
