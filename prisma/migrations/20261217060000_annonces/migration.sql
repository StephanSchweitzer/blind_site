-- Les post-its du tableau de bord deviennent des annonces
-- (docs/annonces-plan-2026-12-16.md).
--
-- ÉCRITE À LA MAIN. Prisma ne voit pas un renommage : il proposait de supprimer
-- "PostIt" et "PostItReaction" et de recréer des tables vides. Tout est donc
-- renommé ici, lignes comprises, puis les liens partent dans leur propre table.
-- Les noms de contraintes et d'index suivent ceux que Prisma attend, pour que
-- `migrate dev` ne voie aucune dérive.

-- ── PostIt → Announcement ──────────────────────────────────────────────────
ALTER TABLE "PostIt" RENAME TO "Announcement";
ALTER SEQUENCE "PostIt_id_seq" RENAME TO "Announcement_id_seq";
ALTER TABLE "Announcement" RENAME CONSTRAINT "PostIt_pkey" TO "Announcement_pkey";
ALTER TABLE "Announcement" RENAME CONSTRAINT "PostIt_authorId_fkey" TO "Announcement_authorId_fkey";

-- « Fait » (pour tous) devient « Retirée » : un post-it fait est une annonce passée.
ALTER TABLE "Announcement" RENAME COLUMN "doneAt" TO "withdrawnAt";
ALTER TABLE "Announcement" RENAME COLUMN "doneById" TO "withdrawnById";
ALTER TABLE "Announcement" RENAME CONSTRAINT "PostIt_doneById_fkey" TO "Announcement_withdrawnById_fkey";
ALTER INDEX "PostIt_doneAt_idx" RENAME TO "Announcement_withdrawnAt_idx";

-- Le jour de rappel devient le dernier jour affiché. Le sens s'inverse (un
-- rappel faisait REMONTER le post-it ce jour-là ; la fin le fait PARTIR) : aucun
-- rappel n'est repris comme fin, sinon un post-it disparaîtrait le jour même où
-- il devait réapparaître. Les annonces reprises n'ont pas de fin.
ALTER TABLE "Announcement" RENAME COLUMN "remindOn" TO "endsOn";
UPDATE "Announcement" SET "endsOn" = NULL WHERE "endsOn" IS NOT NULL;

-- ── Les liens : de quatre colonnes à une table, plusieurs par annonce ──────
CREATE TABLE "AnnouncementLink" (
    "id" SERIAL NOT NULL,
    "announcementId" INTEGER NOT NULL,
    "userId" INTEGER,
    "orderId" INTEGER,
    "assignmentId" INTEGER,
    "billId" INTEGER,

    CONSTRAINT "AnnouncementLink_pkey" PRIMARY KEY ("id"),
    -- Exactement une cible par ligne. Invisible pour Prisma : à garder dans la
    -- liste « Objects Prisma can't see » de CLAUDE.md.
    CONSTRAINT "announcement_link_one_target"
        CHECK (num_nonnulls("userId", "orderId", "assignmentId", "billId") = 1)
);
CREATE INDEX "AnnouncementLink_announcementId_idx" ON "AnnouncementLink"("announcementId");

-- Un post-it n'avait qu'un lien au plus (vérifié par l'API) ; une ligne par
-- colonne remplie, quand même, pour ne rien perdre si deux l'étaient.
INSERT INTO "AnnouncementLink" ("announcementId", "userId")
    SELECT "id", "userId" FROM "Announcement" WHERE "userId" IS NOT NULL;
INSERT INTO "AnnouncementLink" ("announcementId", "orderId")
    SELECT "id", "orderId" FROM "Announcement" WHERE "orderId" IS NOT NULL;
INSERT INTO "AnnouncementLink" ("announcementId", "assignmentId")
    SELECT "id", "assignmentId" FROM "Announcement" WHERE "assignmentId" IS NOT NULL;
INSERT INTO "AnnouncementLink" ("announcementId", "billId")
    SELECT "id", "billId" FROM "Announcement" WHERE "billId" IS NOT NULL;

ALTER TABLE "Announcement" DROP CONSTRAINT "PostIt_userId_fkey";
ALTER TABLE "Announcement" DROP CONSTRAINT "PostIt_orderId_fkey";
ALTER TABLE "Announcement" DROP CONSTRAINT "PostIt_assignmentId_fkey";
ALTER TABLE "Announcement" DROP CONSTRAINT "PostIt_billId_fkey";
DROP INDEX "PostIt_userId_idx";
DROP INDEX "PostIt_orderId_idx";
DROP INDEX "PostIt_assignmentId_idx";
DROP INDEX "PostIt_billId_idx";
ALTER TABLE "Announcement" DROP COLUMN "userId",
    DROP COLUMN "orderId",
    DROP COLUMN "assignmentId",
    DROP COLUMN "billId";

-- Une fiche, une demande… supprimée pour de bon emporte la ligne de lien, pas
-- l'annonce (une suppression douce la garde, barrée à l'affichage).
ALTER TABLE "AnnouncementLink" ADD CONSTRAINT "AnnouncementLink_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnnouncementLink" ADD CONSTRAINT "AnnouncementLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnnouncementLink" ADD CONSTRAINT "AnnouncementLink_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnnouncementLink" ADD CONSTRAINT "AnnouncementLink_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnnouncementLink" ADD CONSTRAINT "AnnouncementLink_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── « Vu », propre à chacun ────────────────────────────────────────────────
CREATE TABLE "AnnouncementSeen" (
    "announcementId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementSeen_pkey" PRIMARY KEY ("announcementId","userId")
);
ALTER TABLE "AnnouncementSeen" ADD CONSTRAINT "AnnouncementSeen_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnnouncementSeen" ADD CONSTRAINT "AnnouncementSeen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── PostItReaction → AnnouncementReaction ──────────────────────────────────
ALTER TYPE "PostItReactionKind" RENAME TO "AnnouncementReactionKind";
ALTER TABLE "PostItReaction" RENAME TO "AnnouncementReaction";
ALTER SEQUENCE "PostItReaction_id_seq" RENAME TO "AnnouncementReaction_id_seq";
ALTER TABLE "AnnouncementReaction" RENAME COLUMN "postItId" TO "announcementId";
ALTER TABLE "AnnouncementReaction" RENAME CONSTRAINT "PostItReaction_pkey" TO "AnnouncementReaction_pkey";
ALTER TABLE "AnnouncementReaction" RENAME CONSTRAINT "PostItReaction_postItId_fkey" TO "AnnouncementReaction_announcementId_fkey";
ALTER TABLE "AnnouncementReaction" RENAME CONSTRAINT "PostItReaction_userId_fkey" TO "AnnouncementReaction_userId_fkey";
ALTER INDEX "PostItReaction_postItId_userId_kind_key" RENAME TO "AnnouncementReaction_announcementId_userId_kind_key";
