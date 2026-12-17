# Plan: from dashboard post-its to « Annonces »

*Written 2026-12-16; built the same day with its recommended defaults (several links, « Vu » per person, author or super admin retires for all, no comments yet). The code is now the source of truth; this file records why.*

## Why

Since the notes on demandes and attributions took the post-it look, the dashboard
post-its overlap with them: a post-it linked to a demande shows inside that window, next to
the note, as a second pink square doing almost the same job. In practice the post-its are
already used as announcements (« Joyeux Noël à tous »). So the split becomes:

- **post-it** = the note on a record (fiche, demande, attribution);
- **annonce** = a message to all the permanents, on the dashboard.

## What changes for the permanents

| Today (post-it) | Tomorrow (annonce) |
|---|---|
| One link at most, and the post-it shows inside the linked record | **Several links**, shown only on the annonce; records show their own note |
| « Fait » closes it **for everyone** | « **Vu** » hides it **for you only**; « Vu par Marie, Paul… » on the card |
| « Rappel le » brings it to the top on that day | « **Jusqu'au** » sends it to « Passées » after that day |
| Tabs: open / « Terminés » | Tabs: « **En cours** » / « **Vues** » (yours) / « **Passées** » (everyone's) |
| — | « **Retirer pour tous** » (author or super admin): straight to « Passées » |
| Reactions ❤️ 👍 🎉 😄 (step 0) | Unchanged, carried over |
| — | Phase 2: flat comments |

Only clicking « Vu » marks an annonce as seen. Loading the dashboard counts for nothing: the
section can be folded away, and « Vu par » is only worth something if the person said so.

## What is lost, and has to be accepted

1. **The shared to-do.** « Rappeler l'imprimeur lundi », marked done once, for everyone,
   disappears: with per-person « Vu », everyone else keeps seeing it. Softened by the end
   date, and by « Retirer pour tous ». Tasks tied to a record go in that record's note.
2. **The reminder.** « Remind me on day X » disappears; the date now means the opposite
   (it sends the annonce away instead of bringing it forward).

Both are the reasons to look at how the post-its are really used on prod first (step 1).

## Steps

### Step 0: reactions on today's post-its (built 2026-12-16, uncommitted)

`PostItReaction` (who, which post-it, which of the four emojis, when; one of each per
person), `PUT /api/post-its/[id]/reactions`, the « Réagir » button and the row of reactions
on the dashboard and `/admin/post-its` cards. Not shown on records, not audited. Migration
`20261217052028_post_it_reactions`. Carries over to annonces untouched.

### Step 1: read prod before deciding the migration (read-only)

```sql
SELECT
  count(*) FILTER (WHERE "doneAt" IS NULL)                                          AS ouverts,
  count(*) FILTER (WHERE "doneAt" IS NOT NULL)                                      AS faits,
  count(*) FILTER (WHERE "doneAt" IS NULL AND "remindOn" IS NOT NULL)               AS ouverts_avec_rappel,
  count(*) FILTER (WHERE "doneAt" IS NULL AND "remindOn" >= current_date)           AS rappels_a_venir,
  count(*) FILTER (WHERE "doneAt" IS NULL AND COALESCE("userId","orderId","assignmentId","billId") IS NOT NULL) AS ouverts_lies,
  count(*) FILTER (WHERE "doneAt" IS NOT NULL AND "doneById" IS DISTINCT FROM "authorId") AS faits_par_un_autre
FROM "PostIt";
```

`faits_par_un_autre` is the to-do signal: a post-it closed by someone other than its author
was used as a shared task. If it is high, reconsider « Vu » per person before going further.

### Step 2: the data model (one migration, hand-edited)

Keep the **tables**, rename the **code**: `model Announcement { … @@map("PostIt") }`, so
the code says what it is and no table is renamed. Prisma would write a rename as
DROP + CREATE: **read the SQL and hand-edit every rename into `ALTER … RENAME`.**

- `Announcement` (table `PostIt`):
  - `remindOn` → `endsOn` (UTC-midnight day, read in `timeZone: 'UTC'`);
  - `doneAt` / `doneById` → `withdrawnAt` / `withdrawnById`;
  - the four link columns move out (below).
- `AnnouncementLink` (new): `announcementId` plus exactly one of `userId` / `orderId` /
  `assignmentId` / `billId`. A hand-written CHECK enforces "exactly one" — **add it to the
  "Objects Prisma can't see" list in CLAUDE.md**. Unique per (annonce, target). Cap at about
  ten per annonce.
- `AnnouncementSeen` (new): `announcementId`, `userId`, `seenAt`, unique pair. « Remettre en
  cours » deletes the row, so it is **not** append-only and not audited.
- `PostItReaction` → `AnnouncementReaction` (`@@map("PostItReaction")`), unchanged.

Data moves in the same file:

- each existing link becomes one `AnnouncementLink` row, then the columns are dropped;
- done post-its keep their dates as `withdrawnAt` / `withdrawnById`, so they land in « Passées »;
- open post-its with a `remindOn`: **drop the date** (recommended), so a reminder doesn't
  vanish on the day it was meant to show up. Decide with the counts from step 1.

Audit: `AUDITED_MODELS` 'PostIt' → 'Announcement'; labels in `lib/audit/labels.ts` and
`record-labels.ts`. The link set is edited as a whole from the form, so `AnnouncementLink`
goes in `OWNED_COLLECTIONS` and is **synced, never replaced** (`.claude/rules/audit-trail.md`).
`AnnouncementSeen` and reactions stay out of the journal.

### Step 3: server and API

- `lib/annonces/` replaces `lib/post-its/`: serializer with `links[]`, `seenBy[]`, `seenByMe`,
  `endsOn`, `past`, `canWithdraw`, `reactions`.
- "Past" is computed when the list is read (`endsOn < Paris today` or `withdrawnAt` set),
  never by a cron, like the activity status.
- Lists: « En cours » = not past and not seen by me, newest first; « Vues » = not past and
  seen by me; « Passées » = past, paginated, most recently ended first.
- `/api/annonces` with `withAdmin` everywhere; `PUT …/[id]/vu` with `{ on }` (same
  desired-state shape as the reactions); `PATCH …/[id]` `{ withdrawn }` for the author or a
  super admin; the reactions route moves under `/api/annonces/[id]/reactions`.
- `/api/post-its*` and `/admin/post-its` redirect to the new paths (add redirects, never
  replace `next.config.ts` wholesale).

### Step 4: interface (a big visual change: wait for Stephan's review before commit)

- Dashboard: the « Post-its » section becomes « **Annonces** », same disclosure arrow and
  « Annonces · 3 » count when folded (the count = « En cours » for me).
- Card: text, links (one line each, struck through if the record is deleted), « Jusqu'au »,
  author and date, « Vu par … » (names on hover/focus, like reactions), the reaction row,
  then the buttons « Vu », « Réagir », « Modifier », « Retirer pour tous ».
- Form: text, « Jusqu'au » (optional), « Ajouter un lien » repeating the current link field.
- `/admin/annonces`: the three tabs. Menu, card and icon renamed (`section-icons.ts`,
  `Backend-Navbar`).
- **Remove `FilePostIts`** from the dossier layout, the demande and attribution windows and
  `EditBillModal`: records show their note, and annonces don't follow you into records.
- Colour: pink now means "note on a record". The annonces need **their own colour**, kept
  in the section palette (see "Open questions").

### Step 5: guide and glossary (same commit as step 4)

- `content/aide/02-page-principale.md`: `#post-its` → `#annonces`, rewritten. Fix the
  `AideLink` anchors, add the synonym « post-it » → annonces in `lib/aide-search.ts`,
  `pnpm aide:check`, recapture the dashboard screenshot.
- The guide sections for demandes/attributions/factures/dossier that mention a linked
  post-it showing on the record.
- `.claude/rules/glossary.md` and CLAUDE.md: post-it = record note; annonce =
  `Announcement` (`@@map("PostIt")`), `/admin/annonces`, `/api/annonces`.

### Step 6: rollout

Locally: `pnpm db:migrate`, the route harness against the dev DB, then the browser. The
back office is outside `pnpm a11y:check`, so keyboard use and screen-reader labels are
checked by hand. Prod: `pnpm prisma migrate status`, then `MIGRATE_DEPLOY_HOST=<host> pnpm db:deploy`
**before** pushing the code: `main` deploys straight to Vercel, and code that reads the new
tables against an old database breaks the dashboard.

### Phase 2: comments (built 2026-12-17, as described below; edit is the author's only, delete the author's or a super admin's)

`AnnouncementComment` (author, text, created, edited, soft-deleted), **flat** under each
annonce. To reply, write « @Marie » or quote; no nesting, no notifications, no email. The
author or a super admin edits or deletes. A comment newer than my « Vu » brings the annonce
back to « En cours » with « 2 nouveaux commentaires »; otherwise comments on seen annonces
go unseen and the thread dies.

## Open questions for Stephan

1. The counts from step 1: is the shared to-do use big enough to keep « Fait » for everyone?
2. Open post-its with a reminder: drop the date (recommended), or turn it into « Jusqu'au »?
3. The annonces' colour, now that pink means notes. → **Decided 2026-12-17: blue**, borrowed from Catalogue (the only hue no neighbour recalls; see `section-icons.ts`).
4. « Vu par 3 sur 7 », i.e. also who **hasn't** seen it: useful for "did everyone see
   that the office is closed?", but it puts names in a "not yet" list. Yes or no?
5. Who can « Retirer pour tous »: author and super admin (recommended), or any permanent as
   with « Fait » today?
