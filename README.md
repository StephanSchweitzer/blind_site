> *Réalisé pour Catherine Porte, et à sa mémoire. Lectrice pour les ECA de 2013 à 2022 et présidente des ECA de mai 2022 à son décès, le 27 octobre 2026.*

# ECA — Site & portail d'administration

Web application for **ECA — Enregistrements à la Carte pour les Aveugles**, a French nonprofit (a délégation of the *Auxiliaires des Aveugles*) that records books and documents on demand for blind and visually impaired listeners, pairing them with trained volunteer readers.

The repository is a single Next.js (App Router) codebase that contains **two distinct applications**:

1. **The public site** — the association's outward-facing website: presentation, catalogue, staff picks, news, and membership info. Its editorial content is database-backed and edited from the back office.
2. **The admin back office** (`/admin`, authenticated) — the internal tool staff use to run operations: members, book catalogue, demandes, attributions, billing, payments, **the audio corpus**, and the audit trail.

🔗 **Live:** [https://eca-aveugles.fr/](https://eca-aveugles.fr/)

---

## 1. Public site

Server-rendered French pages sharing a common `Frontend-Navbar`, glassmorphism styling, and light/dark theming. Every page declares its own metadata, and `app/sitemap.ts` / `app/robots.ts` publish the SEO surface.

The navbar's « Affichage » button sets per-visitor display preferences — text size (125 % / 150 %), text spacing (WCAG 1.4.12 values), a high-contrast mode (also on by default under `prefers-contrast: more`) and reduced motion (also honoured from `prefers-reduced-motion`). They live as attributes on `<html>`, set before first paint by an inline script (`lib/affichage.ts`), remembered in `localStorage`, and scoped in `app/globals.css` to pages carrying the public navbar, so `/admin` is unaffected. The full desktop menu only shows where it fits (1280 px, pushed to 1600 / 1920 / 2400 px as text size and spacing add up). Under Windows' forced colours, buttons that only had a background get an outline back. `/accessibilite` is the public accessibility statement (linked from the footer); `pnpm a11y:check` runs axe-core over every public page in every display configuration.

| Route | Purpose |
|---|---|
| `/` | Home. Presents ECA and its à-la-carte recording service — the human bridge between sighted volunteer readers and visually impaired listeners. |
| `/catalogue` | Public, paginated, searchable browse of the audiobook catalogue, filterable by genre. Server-fetches the first page then hydrates a client component for search/pagination. Books flagged `hiddenFromCatalogue` never appear here. Audio descriptions can be synthesized via AWS Polly. |
| `/listes-de-livres` | "Staff picks" (known internally as *Liste des Livres*) — curated book selections with descriptions and an audio player. Paginated one selection at a time, exportable to PDF with editor, page count and duration. |
| `/dernieres-infos` | News/announcements feed. Client page querying `/api/news` with search + type filters (Général, Événement, Annonce, Actualité, Programmation). |
| `/nous-connaitre/equipe` | "Our team" — **DB-backed** (`TeamMember`), edited at `/admin/team`. |
| `/nous-connaitre/historique` | "Our history" — **DB-backed** timeline (`HistoryEvent`), edited at `/admin/historique`. |
| `/nous-connaitre/informations-pratiques` | "Practical info" — **DB-backed** steps (`PracticalInfo`), edited at `/admin/informations-pratiques`. |
| `/nous-rejoindre` | Membership page — **DB-backed** (`MembershipOption`), edited at `/admin/nous-rejoindre`. |
| `/contact` | Address, phone, email and transit directions — **DB-backed** singleton (`SiteContact`), edited at `/admin/site-contact`. |
| `/accessibilite` | Accessibility statement: what the site offers, how it is checked, known limits, how to report a problem. Static text; the contact lines come from `SiteContact`. Update `DERNIERE_VERIFICATION` when `pnpm a11y:check` is re-run. |

### Caching model

The public pages are statically served and read through `unstable_cache`, tagged from a single registry (`lib/cache-tags.ts`: `catalogue`, `coups-de-coeur`, `news`, `site-contact`, `team`, `historique`, `informations-pratiques`, `nous-rejoindre`). Write routes call `revalidatePublic(tag, path)` (`lib/revalidate-public.ts`) **after** a successful mutation — `revalidateTag(tag, 'max')` for the Data Cache plus `revalidatePath` for the client Router Cache. A write to a book goes through `snapshotPublicBooks` (before) and `revalidateChangedBooks` (after): it invalidates nothing when the public site shows nothing different, the catalogue only when the book is on its cached first page or its title count moves, and the coups de cœur only when the book is in an active list. A genre edit invalidates both (`revalidateCatalogue()`). The fallback `revalidate` is one day. Every invalidation costs ISR writes on Vercel — the pages are regenerated and rewritten by the next visitor or crawler — so invalidate on a real change only.

The back office has no equivalent: its pages are `force-dynamic` and re-read the database on every request. A path-wide `revalidatePath('/admin', 'layout')` used to follow every admin write; it only threw away the prerendered admin pages and the reference-data cache (see `lib/revalidate-admin.ts`). Server Actions call `refresh()` from `next/cache`; route handlers call nothing, the client's `router.refresh()` re-reads.

## 2. Authentication

| Route | Purpose |
|---|---|
| `/auth/signin` | Staff sign-in (NextAuth credentials). |
| `/auth/change-password` | Forced password change. New accounts are created with `passwordNeedsChange: true`; `proxy.ts` redirects them here until they set a real password. |
| `/auth/password-changed-success` | Confirmation screen after a successful password change. |
| `/auth/forgot-password` | Request a reset link. Reachable signed out, and answers identically whatever the address is, so it cannot be used to enumerate accounts. |
| `/auth/reset-password` | Set a new password from a link's single-use token (30 min, SHA-256 at rest, re-checked against the account's *current* access level). |
| `/auth/dev-signin` | Local development only: signs in as `claude@eca.test` and lands on `/admin`. Exists only when `NODE_ENV=development`, `DEV_AUTH_BYPASS=true` and the database is local (see « Signing in locally »). |

Access control lives in `proxy.ts` (protects `/admin/*` and `/auth/change-password`) and in `lib/auth/guards.ts`, which exports the `withAuth` / `withAdmin` / `withSuperAdmin` route wrappers plus `getCurrentUser` / `isAdmin` / `isSuperAdmin`.

**Every API route is guarded, but not all of them by a wrapper.** The exceptions are deliberate — treat anything *not* on this list as a bug:

- **Public by necessity** — `password-reset` and `password-reset/confirm` (someone locked out cannot authenticate; knowledge of the single-use token *is* the authentication), and `auth/[...nextauth]`.
- **Public reads serving public pages** — `polly`, `news` (GET on the list and on `news/[id]`; whitelisted fields, author by displayed name only), `catalogue` and `catalogue/[id]` (the public catalogue's search and shared-link fiche — they read no session, and `listPublicBooks` / `findPublicBook` fix what a visitor may see), `listes-de-livres/page/[page]` (the public lists' later pages, served by ISR), `listes-de-livres/preview` and `listes-de-livres/position`. They take reference input only, and respect `hiddenFromCatalogue` like every other public query.
- **Public GETs on the CMS routes** — `site-contact`, `team`, `historique`, `practical-info`, `membership`: they return the same content the public pages render. Every write on those routes is `withSuperAdmin`.
- **Secret-authenticated** — `cron/*`, on `CRON_SECRET` (§8).
- **Guarded by hand rather than by a wrapper**, because the rule isn't a flat access level: `user/[id]` GET (admins see anyone; a member only their own record, capped at `basic`) and `upload-audio` (`getCurrentUser` + `isAdmin`).

Everything else goes through a wrapper, which also opens the audit-actor scope — that is what puts a name on the writes underneath.

Two independent axes, easy to conflate:

- **`accessLevel`** (permission): `member` → « Membre », `admin` → **« Permanent »**, `super_admin` → « Super Admin ».
- **`memberType`** (role): `auditeur`, `lecteur`, `bienfaiteur` (« Donateur »), `administration` (« Administrateur »), `informaticien`, `tresoriere` (« Trésorière »), plus the legacy `ecouteur` which still renders as « Auditeur ».

Super-admin-only screens 404 or redirect rather than showing a 403 — `/admin/stats` in particular must not reveal that the URL exists.

## 3. Admin back office (`/admin`)

Isolated from the public layout via its own `layout.tsx` + `Backend-Navbar`, grouped into **Livres**, **Gestion**, **Membres** and **Pages**. The landing page is a dashboard of live counts.

**Recherche rapide** (`components/admin/QuickSearch.tsx`, `GET /api/search/quick`) is one box, opened from any back-office page by Ctrl+K (⌘K) or a visible « Rechercher » button, that finds a page, a person, a book or a numbered record and opens it — the dossier, or the list opened on that one row through its deep link. It is kept small on purpose (five people, five books): a way in, not a results page.

### Livres

| Route | Purpose |
|---|---|
| `/admin/books` | Catalogue CRUD. Search with availability pills, audio-presence and "hidden from catalogue" filters consolidated into a *Filtres* popover; create with ISBN check + Google Books lookup; per-book edit. Deleting a book is a **soft delete** (`Book.deletedAt`), undone from `POST /api/books/[id]/restore`; before the confirmation opens, `books/[id]/deletion-check` says what blocks it (live demandes or attributions) and what to decide about its audio folder (`lib/books/deleteBookWithAudio.ts`). |
| `/admin/genres` | Genre taxonomy applied to books. |
| `/admin/listes-de-livres` (+ `new`, `[id]`, `[id]/apercu`) | Build staff-pick selections: pick books (with a warning when a book is already in another list), record a description, reorder, export to PDF. `apercu` shows a list exactly as visitors will see it — hidden lists included, which is mostly why it exists. |
| `/admin/review` | **Doublons.** The duplicate-fusion queue, fed by `needsReview` / `id_arbre` from the Access import. Pairs a flagged book with its counterpart, shows the diff, and fuses on confirmation. A pair holding **two different recordings** cannot be fused: it is escalated instead (`escalatedAt` + an email via `lib/email/sendReviewEscalation.ts`) and left for a human. |
| `/admin/audio-orphelins` | **Audio orphelin.** Bucket folders no book points at, in three tabs — *à traiter*, *rattachés*, *écartés*. A folder can be listened to in place before being relinked, so a recording is never attached to the wrong catalogue entry on the strength of a folder name. Deleting a linked book re-opens its row as *à traiter* rather than letting it drop silently out of the queue. |
| `/admin/audio-corbeille` | **Corbeille audio.** Deleted tracks waiting out their 14 days, with restore and « Supprimer définitivement » — see §5. |

### Gestion

| Route | Purpose |
|---|---|
| `/admin/orders` | **Demandes** — listeners' recording requests: book, media format (required per ouvrage), delivery method, status, billing status, tarif. |
| `/admin/assignments` | **Attributions** — the work of recording a demanded book, tracked through a status state machine, with reader assignment/history and reception/sent/returned dates. |
| `/admin/bills` | **Factures** — invoices grouping billable demandes per client, with issue/payment tracking and a `BillEvent` audit trail. Revue factures (one per demande priced by the page, §6; their DRAFT prints as the pro-forma) carry a badge. |
| `/admin/payments` | **Paiements** — payments recorded against clients/bills (cotisations, enregistrements, dons, divers). The list exports to CSV with exactly the search, filters and sort on screen (`payments/export`). |
| `/admin/stats` | **Super-admin only.** Trend cards, a per-staff heatmap, a members chart and the 14-day audit journal, with a click-through detail drawer. Day/time maths is pinned to Europe/Paris. |

### Membres

| Route | Purpose |
|---|---|
| `/admin/users` → `/admin/users/[type]` | Member directory, tabbed by member type (auditeurs, lecteurs, bienfaiteurs, permanents). |
| `/admin/users/dossier/[id]` | A member's full dossier: profile plus sub-tabs for **attributions**, **demandes**, **factures** and **paiements**, with a cotisation status banner. |
| `/admin/disponibilites` | **Disponibilités** — planning view over member availability: a timeline of indisponibilités, a coverage chart, per-person editing without leaving the page, language filters, and a count of genuinely free lecteurs. Loading the page also closes any indisponibilité that has reached its term, so it is never cached. |
| `/admin/profile` | The signed-in staff member's own profile / password. |

`/admin/aide` — the staff mode d'emploi, reachable by every signed-in account; see §4.

### Pages (CMS, super-admin only)

`/admin/news`, `/admin/site-contact`, `/admin/team`, `/admin/historique`, `/admin/informations-pratiques`, `/admin/nous-rejoindre` — the editable content behind the public pages, with drag-and-drop ordering, an icon picker and a theme picker (`components/admin/IconPicker.tsx`, `ThemePicker.tsx`). Every save invalidates the matching public cache tag.

---

## 4. In-app help (mode d'emploi)

`/admin/aide` is the staff user guide — every admin page carries an « Aide » button
(`AideLink`, `components/ui/admin/AideLink.tsx`) pointing at its section. It replaced a
Google Doc that had drifted from the product it described (a two-month late rule that was
actually thirty days, a flat tariff that had become per-CD, a « Don » flow that no longer
accepted an anonymous donor) — the guide now renders two ways from **one** source, so there
is nothing left to fall out of sync.

- **Content** — `content/aide/<order>-<slug>.md`, one file per section (`01-composants-de-base.md`
  … `17-mon-compte.md`), each with a small YAML frontmatter (`title`, `slug`, `order`).
  `lib/aide.ts` is the only reader: `listAideSections()` for the summary at `/admin/aide`,
  `getAideSection(slug)` for one page, `getAllAideSections()` for the PDF. Screenshots live in
  `content/aide/images/`, served by the guarded route `app/admin/aide/images/[name]` —
  deliberately **not** `public/`, which `proxy.ts` does not cover.
- **Anchors, never page numbers.** A link is `/admin/aide/<slug>#<heading-slug>`
  (`lib/aide-slug.ts` derives the anchor from the heading text) — a heading survives a rewrite,
  a page number does not. `pnpm aide:check` (`scripts/check-aide-links.ts`) fails if an
  `AideLink`'s `section` doesn't resolve to a real file, or if a search synonym in
  `lib/aide-search.ts` (`AIDE_SYNONYMS`) no longer leads to a word of the guide — the search
  bar on `/admin/aide` is built from the same Markdown, one entry per heading. It is **not** part of `pnpm build` or
  the commit hook, so run it after adding or moving an `AideLink` — otherwise a broken help
  link quietly sends someone to the wrong page.
- **The PDF is rendered at build time, never committed** — `pnpm build` runs
  `scripts/build-aide-pdf.ts` (also `pnpm aide:pdf`), which writes `generated/mode-d-emploi.pdf`
  (git-ignored, traced into the route's function). Rebuilt from the same Markdown on every
  deploy, it can't drift from the online guide; rendering it per click took ~15 s on Vercel.
  `/admin/aide/pdf` (`withAuth`, since the guide is for anyone who can reach `/admin`) serves
  that file in production and falls back to rendering on request in dev (or if the file is
  missing). The render (`lib/aide-pdf.ts`) passes the same Markdown through
  `@react-pdf/renderer` (`components/aide/AideGuidePDF.tsx`), via `lib/aide-blocks.ts` — a small
  parser purpose-built for this content (headings, paragraphs, images, tables, block quotes,
  links) that re-joins hand-wrapped plain-text lines into paragraphs the way `react-markdown`
  already does on screen, and resolves an internal `[texte](/admin/aide/slug)` link to an
  absolute URL (a PDF has no base to resolve against). The response is **streamed**
  (`renderToStream` + `Readable.toWeb`), not buffered: Vercel caps a function response body at
  4.5 MB and the guide alone runs past 11 MB once screenshots are embedded.
  `AidePdfButton` (`components/aide/AidePdfButton.tsx`) fetches rather than links to it, so it
  can show "Préparation…" for the few seconds the render takes; the print action opens its tab
  **synchronously inside the click** (a `window.open` after an `await` gets blocked as a
  popup) with a waiting page, then rewrites it to an `<iframe>` whose `load` handler calls
  `contentWindow.print()` once the PDF is ready.
- **Screenshots are maintained, not hand-captured** — `pnpm aide:shots`
  (`scripts/capture-aide-screenshots.mjs`) drives the app to recapture them, `pnpm aide:optimize`
  compresses them (what keeps the PDF under the response cap above), `pnpm aide:annotate` draws
  the numbered markers some sections reference in prose.
- The pre-existing guide (`user_guide/*.pdf|docx`) is the frozen original, kept for reference
  only — never edited, never read from.

## 5. Audio storage (Backblaze B2)

The recordings are the association's most valuable and least replaceable asset: most are the only copy in existence. Everything in this section is shaped by that.

### The bucket

Storage is **Backblaze B2 through its S3-compatible API** — not AWS S3, and not Vercel Blob (which still holds only Polly blurbs and the small `upload-audio` clips). The bucket is **private**; nothing is ever served from a public URL.

Layout, inherited from the Access-era NAS and preserved verbatim:

```
dirt/<année>/<n° de dossier>  <titre>/<n° de tête> <n° de piste> <titre>.mp3
dirt/2022/21525  Le secret de l!abbé Saunière/1000 22- Le secret de l'abbé Saunière.mp3
corbeille/<bookId>/<timestamp>-<filename>            # soft-deleted tracks
```

`Book.audio_filepath` **is** the bucket prefix since the path backfill — no translation at read time. The folder number is the Access id (`source_access_id`), which is what lets the orphan screen match a folder back to a book.

### The upload / download workflow

**The bytes never transit Vercel.** A folder of forty tracks is several gigabytes; proxying that through a serverless function would be slow, metered and pointless.

```
browser ──① POST /api/books/[id]/audio/upload-url ──► server   (names files, signs PUT URLs)
        ◄── presigned PUT URLs + assigned filenames ───┘
browser ──② PUT ────────────────────────────────────► B2       (the actual bytes)
browser ──③ POST /api/books/[id]/audio/commit ─────► server   (HEAD-verifies each key,
                                                                refreshes the cached state)
```

Consequences that shape the code:

- **The server names the files, not the browser.** Playback order comes from `naturalCompare` over the whole filename, because the corpus has no uniform track numbering (`1000 22- Titre.mp3`, `1000  01 Titre.mp3`, date stamps like `1000 141201_1224.MP3`). `nextTrackName` (`lib/audio/naming.ts`) guarantees a new name **sorts after** the folder's current last track, or refuses — a track that sorts into the middle plays an audiobook's chapters out of order. **Nothing renames an existing key on its own** — no upload, backfill or repair ever touches one. The single exception is deliberate and manual: `PATCH /api/books/[id]/audio/track`, where an admin fixes a filename that is *itself* what puts the track in the wrong position (see *Deletion is a corbeille*), confirming the target by echoing its exact current name.
- **The Content-Type is decided server-side**, because the signature covers it and browsers guess differently.
- **`XMLHttpRequest`, not `fetch`**, in `hooks/useAudioUpload.ts` — fetch cannot report upload progress, and a 50 MB track with no progress bar looks hung. A `finalisation` phase covers the gap between the last byte leaving the machine and B2 acknowledging the write.
- **B2 answers a share of requests with 500/503 by design** (a full or offline storage vault means "ask for another one"). The AWS SDK absorbs this for server-side calls; the browser bypasses the SDK, so the retry layer is built by hand — retried PUTs, retried signing, retried verification, and a second full pass for files the server could not confirm. What survives all of that is reported per file, with the original filename and a sentence saying what to do.
- **A CORS rule allowing `s3_put` from the site origin is mandatory.** The B2 console cannot express "two specific origins + PUT", so `scripts/set-audio-cors.ts` sets it through `PutBucketCors`.
- **Downloads are presigned GETs** (1 h TTL), and `hooks/useAudioFolderZip.ts` zips a whole folder in the browser — streaming to disk via `showSaveFilePicker` where available, buffered into a Blob elsewhere (and the dialogue warns first). `client-zip` stores rather than deflates: MP3s do not compress.

### Deletion is a corbeille, not a delete

`lib/audio/trash.ts`. Removing a track **copies it to `corbeille/`, verifies the copy at the right size, writes the `DeletedAudioTrack` row, and only then removes the original**. B2 versioning exists but expires noncurrent versions after 30 days and cannot record *which portal user* deleted what.

- Bulk deletion (`softDeleteTracks`) is one operation, not a loop: copies run pooled, rows go in two `createMany` calls, originals leave in one `DeleteObjects` call, and the folder placeholder + state refresh happen once. A 77-track folder costs ~20 sequential steps instead of ~900.
- It is **resumable** — already-parked tracks are skipped, so a timed-out call can simply be made again.
- Emptying a folder writes a `.bzEmpty` placeholder so the prefix survives; otherwise "an admin emptied this" (`FOLDER_EMPTY`) would read as "this book's path points nowhere" (`FOLDER_MISSING`).
- Restoring refuses to overwrite an occupied key.
- A **nightly purge** (14 days) really removes the bucket object. Every row that predates the purge shipping carries `retainForever = true`, so the "restorable at any time" promise already shown for those deletions keeps holding.
- **« Supprimer définitivement »** on `/admin/audio-corbeille` does the same deletion on demand, for a file or a whole book's group, after a confirmation — for takes deleted on purpose that shouldn't sit in the book's corbeille for 14 days. It also applies to `retainForever` rows, and records who confirmed it (`purgedById`).

Renaming (`lib/audio/rename.ts`) is the same copy-verify-delete sequence — S3/B2 has no rename primitive.

### AppleDouble stubs

The corpus was migrated through a Mac, which writes a `._name.ext` beside every file copied onto a non-Mac filesystem. Those stubs carry the audio extension and none of the content: they were counted as tracks, doubling the reported count of ~160 books and blocking their duration outright (a total is refused unless every track resolves). They are now ignored on read (`isAudioKey`), refused on upload (`isAppleDoubleName`), and the ~1 856 already stored were removed by `scripts/purge-apple-double.ts` — which checks the name, the size **and** the AppleDouble magic number `00 05 16 07` before deleting anything.

### Durations, measured from header bytes

`lib/audio/duration-probe.ts` reads a track's playback length out of its own header — MP3 Xing/VBRI frame counts, MPEG CBR bitrate, MP4 `mvhd`, WAV byte rate, FLAC sample count. A 500 MB folder is measured with a few **ranged GETs of 16–64 KB**, not a transfer. `exact: true` means the encoder stated the count; `exact: false` is a bitrate estimate, only recorded once the file is confirmed constant-bitrate.

Results are cached per file in `AudioTrackDuration`, keyed on filename **and size** — a track replaced by a re-recording under the same name misses the cache and is re-measured. `Book.readingDurationMinutes` is written **only when every current track resolves**: a partial sum understates the recording, and this figure reaches the public catalogue and the Coup de cœur PDF. The « Recalculer » button (`POST /api/books/[id]/audio/duration`) is what made durations possible for the ~10 200 imported books that could never have an upload event.

### The cached state columns

`Book.audioLinkStatus` / `audioTrackCount` / `audioSizeKb` / `audioCheckedAt` are a **cache of the bucket**, refreshed in bulk by `scripts/sync-audio-links.ts` and on every mutating route through `refreshBookAudioState()` (`lib/audio/state.ts`) — the single writer, so the UI and the next nightly run agree instead of flip-flopping. Statuses: `OK`, `FOLDER_EMPTY`, `FOLDER_MISSING`, `NO_PATH`, `UNVERIFIED`.

Two guards apply to every key the client sends back: `resolvePrefix` forces a trailing slash (so `…/21525 Titre` cannot match `…/21525 Titre bis/`), and `isKeyInsidePrefix` re-checks containment at every write entry point rather than trusting the listing the browser was handed.

### Module layout, and the `-core` split

```
lib/audio/
  bucket-core.ts     S3/B2 client, listing, presigning, copy/delete  (no `server-only`)
  bucket.ts          `import 'server-only'` + re-export — what app code imports
  measure-core.ts    measuring one track from a range reader          (no `server-only`)
  measure.ts         server-only wrapper: bucket + AudioTrackDuration cache
  duration-probe.ts  pure header parsers (MP3/MP4/WAV/FLAC)
  naming.ts          upload naming rules, AppleDouble detection, folder prefixes
  folder-selection.ts turning a picked folder into an upload batch
  state.ts           refreshBookAudioState, prefix/containment guards
  trash.ts / trash-prefix.ts / purge.ts   corbeille + retention
  rename.ts          copy-verify-delete rename
```

The `-core` files omit `server-only` **on purpose**: the maintenance scripts run under plain Node, where `server-only` throws, and a second implementation is how a backfill and a button end up disagreeing about the length of the same file. The B2 credentials stay server-side either way — app code imports the guarded wrapper, and the browser only ever receives expiring presigned URLs.

## 6. Pricing, billing and the demande lifecycle

**The tarif is derived from the weight of the recording** (`lib/pricing.ts`): every started CD costs 3 €, minimum one CD. What a CD holds — 720 Mo — is defined once, in `lib/cd-capacity.ts`, and the audio ZIP's one-folder-per-CD split reads the same figure. It is always a *proposal* — the field stays hand-editable; it exists so large books stop being billed at the default.

`repriceOpenOrdersForBook` (`lib/pricing-sync.ts`) is called from `refreshBookAudioState`, i.e. the one function every path that can change the weight already goes through (upload, delete, restore, orphan relink, fusion). It only touches demandes that are still adjustable — `ADJUSTABLE_ORDER_WHERE`: unbilled, not priced by the page, and on no facture or on a `DRAFT` one. An issued facture has been printed and sent; a paid or soldée one is locked.

**A demande can instead be priced by the page** (`PagePricingFields`, `lib/orders/pagePricing.ts`): pages read, pages counted, price per page (3 € suggested, `PRICE_PER_PAGE_EUR`) and an optional transfer fee. Its cost is derived by `pageCostEuros` — counted pages, or read pages when none are entered, × price, + fee; there is no fixed « 3 pages for 1 » rule, because the ratio varies from document to document. Such a demande leaves weight-based repricing, and when it reaches « Terminé » it gets its **own facture** (`BillKind.PROFORMA`, `ProformaPDF`), opened as a DRAFT with no threshold: that draft prints as the « FACTURE PRO-FORMA » sent to the client, and once issued the same bill prints as a plain « FACTURE ». The draft and threshold accruals only look at standard factures, and attaching a demande by hand refuses to mix the two kinds.

The chain, in order:

```
audio deposited → book re-read, demande re-priced   (usually on no facture yet)
attribution « Terminé »                              (refused without weighed audio)
demande → « Attente envoi vers auditeur »            (automatic)
demande closed by hand, the day it ships             (closureDate = the expédition)
accrual onto a DRAFT facture
```

Status rules live in `lib/statusSync.ts` and are **deliberately asymmetric** — an attribution owns its reader and its send/return dates, so a demande may only push a status down when it stays consistent with those:

- `SOLDE` is retired as a workflow status (it belongs to factures) and `ATTENTE_AUDITEUR` is demande-only — both are `isOrderOnlyStatus`.
- « En cours » describes a book out with a lecteur, so it is never typed on a demande.
- `A_FAIRE` is duplication-only: a duplication owns no attribution and has a two-state lifecycle.
- **Finishing an attribution no longer closes its demande.** The retour du lecteur and the envoi à l'auditeur are different events; a recording that came back but was never sent stays visible instead of closing itself.

Bill totals auto-recompute, bills lock at `PAID`/`SOLDE`, and every mutation is recorded in the append-only `BillEvent` log. Exporting a PDF from a `DRAFT` bill triggers a confirmation dialog. Cotisation status is computed by the pure `lib/cotisation.ts` (usable from both server and client), and donateurs are never nagged about a cotisation they do not owe.

## 7. Audit trail

`lib/audit/*` installs a **Prisma client extension** that turns every write to an audited model into an `AuditEvent` row. There are deliberately **no per-action logging calls anywhere in the codebase** — a route that forgets to log is not possible.

- `create` → CREATE with `{ field: [null, value] }`; `update`/`upsert` → UPDATE with only the fields that *moved*; `delete` → DELETE with a full row snapshot; `updateMany`/`deleteMany` → one event per row up to a limit, then a single summary event.
- Audited models are the business core. **Not** audited: `AuditEvent` itself, the other append-only logs, machine-written tables rewritten wholesale by scripts, and the pure join tables. `AudioTrackEvent` is the deliberate exception — audio actions otherwise touch no audited row, since `refreshBookAudioState` writes are wrapped in `withoutAudit()`.
- Stated limits: `$queryRaw`/`$executeRaw` bypass the pipeline entirely; nested writes are captured on the parent's event; the event is written after the observed write succeeds, so the trail may over-report but never under-reports.
- **Retention is 14 days, dropping itself to 7** if the table alone gets fat enough to matter. The production database is a Supabase free tier — 500 MB, and it goes **read-only** past that, so an unbounded audit log would take the portal down.

`/admin/stats` reads it: bursts of related events are folded into one row, records are named rather than shown as bare ids, the journal is searchable, and only decisions are traced — observations are kept out.

## 8. Scheduled jobs

Declared in `vercel.json`, all four implemented under `app/api/cron/`:

| Cron | Schedule (UTC) | What it does |
|---|---|---|
| `/api/cron/expire-unavailability` | `10 2 * * *` | Closes indisponibilités that have reached their term. |
| `/api/cron/purge-audit-events` | `40 2 * * *` | Drops `AuditEvent` rows past the retention window. |
| `/api/cron/purge-audio-trash` | `10 3 * * *` | Permanently removes corbeille objects past 14 days (`retainForever` rows exempt). |
| `/api/cron/refresh-search-vocabulary` | `40 3 * * *` | Refreshes the `search_vocabulary` materialized view behind « Vouliez-vous dire … ? » (§9), concurrently so suggestions keep working meanwhile. A name entered today is searchable at once, but only proposed as a correction after this has run. |

All four accept Vercel's scheduler, which sends `Authorization: Bearer $CRON_SECRET`. **With no `CRON_SECRET` configured they refuse rather than standing open.**

The two purges and the vocabulary refresh additionally accept a **signed-in super admin** — the purges so they can be forced from `/admin/stats` when the size warning appears, the refresh to force it after an import. `expire-unavailability` does not, and does not need to: its on-demand equivalent is `POST /api/availability/expire` (`withAdmin`), the « Clôturer » button on `/admin/disponibilites`, which runs the same idempotent sweep.

## 9. API layer (`app/api`)

Standard REST CRUD per entity (`books`, `genres`, `news`, `orders`, `assignments`, `bills`, `payments`, `listes-de-livres`, `user`), plus:

**Audio**
- `books/[id]/audio/manage` — the same folder as the management dialogue needs it: raw keys, empty folders included (`withAdmin`).
- `books/[id]/audio/state` — the cached columns only; cheap enough to ask for on sight, for a badge.
- `books/[id]/audio/upload-url` — mints presigned PUTs, assigns filenames, creates the book's folder inline the first time it uploads; refuses (409, points at `/admin/audio-orphelins`) when the folder number the corpus would give it is already occupied by something else.
- `books/[id]/audio/commit` — HEAD-verifies what landed; a wrong-size object is removed as a truncated upload.
- `books/[id]/audio/track` — delete one track (to the corbeille) or rename it; the caller must echo the exact filename back.
- `books/[id]/audio/tracks` — bulk delete of a whole folder; the caller must echo the track count, re-checked against a fresh listing.
- `books/[id]/audio/trash` — the corbeille for one book, with restore.
- `books/[id]/audio/duration` — « Recalculer »: measure from the bucket and rewrite the duration.
- `audio-orphans/[id]/tracks` — listen to an orphaned folder before relinking it. The prefix comes from the row, never the request.

**Books, demandes, factures — beyond CRUD**
- `books/[id]/deletion-check` — what blocks a deletion and what the audio folder holds, asked *before* the confirmation opens; a GET with no side effect.
- `books/[id]/usage` — how many demandes and attributions name the book (`BookUsageLinks`), with links to the filtered lists.
- `books/[id]/restore`, `orders/[id]/restore`, `bills/[id]/restore` (and `user/[id]/restore`) — undo a soft delete as a column write, not a rebuild from the journal. A demande whose facture moved on meanwhile comes back detached from it; a facture comes back as an empty draft, since its demandes and payments may already sit elsewhere.
- `assignments/[id]/readers` — an attribution's reader history.
- `payments/export` — CSV of the payments list, same selection as the screen (`lib/payments/list-query.ts`).
- `listes-de-livres/memberships` — which books are already in which list, for the picker's warning.

**Search** — `search/quick` (Recherche rapide, §3) and `search/suggestions`. The admin search bars share one engine: `lib/search.ts` (tokenizing, field builders), `lib/search-normalize.ts` (folding apostrophes and other typography on both sides — the `Book` table holds both « ' » and « ’ »), `lib/search-query.ts` (client-safe helpers). When a search finds nothing, `lib/search-rescue.ts` proposes the objects it would have found without each active filter, then spelling corrections and dropped words from `lib/search-suggest.ts`, which guesses from the `search_vocabulary` trigram index and **verifies every guess with the list's own count** before showing it — so nothing is proposed that leads to another empty page, and a word from a hidden book can never surface. `search/suggestions` returns unverified candidates and is admin-only for that reason; the pickers verify them with their own fetcher.

**Stats & audit** — `stats/trends`, `stats/staff`, `stats/staff/details`, `stats/members`, `stats/audit`, `stats/audit/[id]/restore`.

**Availability** — `availability`, `availability/[id]`, `availability/expire`.

**CMS** — `site-contact`, `team`, `historique`, `practical-info`, `membership`.

**Accounts & sign-in** — `auth/[...nextauth]`, `password-reset` / `password-reset/confirm` (the forgotten-password flow), `user/change-password`, `user/password-status`, `user/[id]/reset-password` (a super admin re-sends credentials), `user/[id]/status` / `activity` / `cotisation` / `restore` / `mailing-label`, `user/search`, `user/update`, and the self-service `user/me/activity` / `user/me/unavailability`.

**Other** — `polly` (a catalogue book's spoken announcement — title, author, reading duration, description — synthesized once per book and cached in `Book.polly_audio_url`, the file itself on Vercel Blob), `google-books` (metadata proxy with retry aligned to Google's guidance), `upload-audio` (the small recorded clips behind a coup de cœur description → Vercel Blob), `books/check-isbn` / `user/check-duplicate` (soft duplicate warnings), `orders/recording-check`, `bills/eligible-orders`, `listes-de-livres/preview` / `position` (public search helpers), and `news/search`. The statuts, formats, civilités and genres the admin forms list come preloaded from `app/admin/layout.tsx` (`lib/reference-data.ts`, cached under the `reference-data` tag), not from lookup routes. The edit modals (demande, attribution, personne, livre) open at once on a skeleton and load their record in one request through `hooks/useRecordLoader.ts` — the demande's auditeur, livre, permanent and linked attribution come with `GET /api/orders/[id]?include=client,book,staff,assignment`.

## 10. Data model (Prisma / PostgreSQL)

Core entities: `User` (+ `Address`, `ReaderLanguage`), `Book`, `Genre`, `Orders`, `Assignment` (+ `AssignmentReader`), `Bill`, `Payment`, `CoupsDeCoeur`, `News`, plus the reference tables `MediaFormat`, `Civility`, `Status`.

**Append-only event logs** — insert only, never update or delete: `BillEvent`, `OrderEvent`, `AssignmentEvent`, `UserActivityEvent`, `BookMergeEvent`, `BookReviewEvent`, `AuditEvent`, `AudioTrackEvent`.

**Audio tables** — `OrphanAudioFolder` (folders no book claims), `DeletedAudioTrack` (the corbeille), `AudioTrackDuration` (the measurement cache), `AudioFilepathBackup` (pre-backfill snapshot of the NAS paths, since the rewrite is one-way).

**CMS tables** — `SiteContact` (singleton, id = 1), `TeamMember`, `HistoryEvent`, `PracticalInfo`, `MembershipOption`.

**Accounts** — `PasswordResetToken` (only the SHA-256 of a reset link's secret).

Notable patterns:

- **Soft delete** — `deletedAt` on `User`, `Book`, `Orders`, `Assignment`, `Bill` and `Payment`. A global Prisma query extension (`lib/prisma.ts`) hides deleted rows for `User`, `Book`, `Orders` and `Assignment` — the ones whose children cascade onto append-only history (`OrderEvent`, `AssignmentEvent`, `AssignmentReader`), which a physical delete would destroy. `Book` joined later for a related reason: demandes and attributions reference it with `RESTRICT`, live or soft-deleted, so a book with any history was physically undeletable — deleting it now sets `deletedAt` instead (`lib/books/deleteBookWithAudio.ts`). It filters **list reads only** (`findMany` / `findFirst` / `count` / `aggregate` / `groupBy`): `findUnique` is deliberately left alone, because Prisma forbids a non-unique `deletedAt` in its `where` and because a by-id read is intentional admin access that must still resolve a deleted row — so detail routes check `deletedAt` themselves. Raw SQL bypasses the extension entirely; the `/admin/stats` queries filter it by hand.
- **`audioSizeKb` is in kibioctets, not bytes** — a byte count overflows `Int` past 2 Gio and would force `BigInt`, which neither `NextResponse.json` nor the client-component boundary can serialize, and a raw `Book` row crosses both.
- **`hiddenFromCatalogue`** keeps sensitive or personal titles off the public site while leaving them fully usable in the back office.
- Enums for delivery method, billing/order status, bill kind (standard / pro-forma), payment type/method, member type, access level, news type, team section, language, save type, user activity status, audit operation, the event-log types, audio link status and audio track action.

The Prisma client is generated to `app/generated/prisma` (custom output), configured in `prisma.config.ts` with `@prisma/adapter-pg`.

## 11. Component architecture

Three layers: app-specific components at the top of `components/`, the shadcn/ui primitives in `components/ui`, and the back-office kit in `components/ui/admin`.

### First layer (`components/*.tsx`)

| Component | Role |
|---|---|
| `Frontend-Navbar` | Public navigation (client). Appends an "Administration" link only when authenticated. |
| `Backend-Navbar` | Admin navigation (client), grouped Livres / Gestion / Membres / Pages. Rendered once in `app/admin/layout.tsx`. |
| `ThemeToggle` | Light/dark switch via `next-themes`, hydration-safe (`useSyncExternalStore`). |
| `BookModal` | Public, read-only book detail dialog. Expandable description, clickable genre chips, Polly "speak" button. |
| `Markdown` | Shared `react-markdown` + `remark-gfm` renderer for DB-backed content. |
| `AudioRecorder` | Wraps `MediaRecorder` (record → segment → confirm/clear); feeds `upload-audio`. |
| `ChangePasswordDialog`, `NewsTypeBadge`, `loading-skeleton`, `userWarnIfUnsavedChanges` | Password strength meter; news type badge; themed spinner; dirty-form navigation guard. |
| `components/admin/IconPicker`, `ThemePicker` | Pickers for the CMS editors. |
| `components/admin/QuickSearch` | The back office's Ctrl+K « Recherche rapide » (§3). |

### Back-office kit (`components/ui/admin`)

Built on semantic theme tokens (`bg-card`, `border-border`, `text-foreground`) so light/dark stays consistent.

- **Layout primitives** — `AdminCard`, `AdminDashboardCard`, and `AdminPaginatedList` (`AdminPagination.tsx`) — the list frame most admin lists now render through (books, demandes, attributions, factures, corbeille, orphelins…), with pagination that stays readable on a phone.
- **Entity search kit** — `EntitySearchCombobox` (debounced search-and-pick popover: `AbortController` cancellation, stale-results-while-loading, keyboard navigation, a spinner while a selection resolves) on `hooks/useEntitySearch`, plus `UserSearchCombobox` (optionally `assignable`-filtered), `BookSearchCombobox` and `BillSearchCombobox` (bill number, linked book/author, or payment reference — used by `PaymentFormBackendBase` to pick the facture a payment settles, replacing what used to be a plain dropdown of up to 100 bills). Don't hand-roll a search popover.
- **Form bases** — `BookFormBackendBase`, `UserFormBackendBase`, `OrderFormBackendBase`, `AssignmentFormBackendBase`, `BillFormBackendBase`, `PaymentFormBackendBase`, `GenreFormBackendBase`, `NewsFormBackendBase`. **The "new" form and the "edit" modal render the same base**, differing only in whether `initialData` is present — except for demandes, whose create form (`AddOrderFormBackend`) takes several books at once — the DRY spine of the admin.
- **Modals** — `BookModalBackend`, `EditBookModal`, `Add`/`EditAssignmentModal`, `EditOrderModal`, `EditBillModal`, `EditPaymentModal`, `EditUserModal`, `DeleteBillModal` / `DeletePaymentModal`. `EditBillModal` encodes the billing state machine (DRAFT→BILLED→PAID→SOLDE, BILLED can reopen); `EditUserModal` is permission-aware.
- **Audio manager** — `BookAudioButton` / `BookAudioModal` (upload with per-file progress, folder or plain-file picker with the same batching UX, per-track durations, folder zip download, corbeille with restore), plus `RenameAudioTrackModal`, `DeleteAudioTrackModal`, `DeleteAllAudioTracksModal`.
- **Auxiliary display** — `BillHistory`, `UserActivityHistory`, `UserActivityGuardDialog` (blocks assigning work to inactive users, pairs with `useUserActivityGuard`), `CotisationStatusBanner`, `ActivityStatusFields`, `ReaderLanguagesField`, `AssignmentFormErrors`, and `BillPDF` / `BillPDFButton` (`@react-pdf/renderer`; the button also issues the bill DRAFT→BILLED). **`BillPDF` uses adaptive density spacing — preserve that logic when editing.** `ProformaPDF` follows the same layout for a pro-forma, on one page and without adaptive density, since it carries a single demande.

**Page interaction pattern (uniform across the admin):** a server `page.tsx` fetches rows via Prisma → passes them to a client `*-table.tsx` → the table owns search/pagination (through `AdminPaginatedList`) and modal open-state → a row action renders an Edit/Add/Delete modal → which renders the shared `FormBackendBase` → which calls `/api/<entity>` → whose callback triggers `router.refresh()`. Deep-link params open the matching modal directly (payments, news).

### Hooks (`hooks/`)

`useEntitySearch`, `useVerifiedSuggestions` (a picker's « Vouliez-vous dire … ? » with the items each proposal finds), `useRecordLoader` (open-a-record state for the edit modals), `useListUrl` (a public list's search and page kept in the URL), `useAudioUpload`, `useAudioFolderZip`, `useUserActivityGuard`, `useRecordingAdvice` (a recording still under way for this book, which blocks a duplication), `useCopyToClipboard`, `useFormToast`, `useInvalidField`, `use-toast`.

## 12. Type system

`types/index.ts` re-exports three barrels — `models`, `api`, `shared` — forming one typed chain:

**Prisma model → `model.ts` fetch configs → `api.ts` validated I/O → `shared` `FormData` → `FormBackendBase` → modal → table → page.**

- **`types/models/*.model.ts`** — database shape. Relation-expanded variants via `Prisma.XGetPayload<…>` and reusable `select`/`include` configs written `as const satisfies Prisma.XSelect`. These are the single source of truth for *how to fetch* an entity, shared across route handlers so response shapes never drift.
- **`types/api/*.api.ts`** — the wire contract. `Summary`/`BasicInfo` picks, query-mode Zod enums (`basic|detailed|full`), `Response` types derived from the model selects, and Zod `Create`/`Update` schemas with inferred types — the route validates with the schema and the client imports the inferred type from the same file.
- **`types/shared/frontend.types.ts`** — UI shapes not 1:1 with DB rows: `Simple*` projections, list-item view models, the `*FormData` interfaces the form bases bind to, and generic envelopes (`PaginatedResponse<T>`, `ApiResponse<T>`, `PaginationParams`…).

## 13. Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Prisma 7 + PostgreSQL (Supabase) · NextAuth v4 · Tailwind CSS + shadcn/ui + Radix · Zod 4 · **Backblaze B2 via `@aws-sdk/client-s3` + `s3-request-presigner`** · AWS Polly · Vercel Blob · `client-zip` · React Email + Resend · `@react-pdf/renderer` · pnpm · Husky · deployed on Vercel.

Server state is fetched in the route handlers and in `hooks/` with plain `fetch` + `AbortController` (see `useEntitySearch`), and freshness comes from `router.refresh()` after a mutation plus the two revalidation helpers. There is deliberately **no client-side query cache** — `@tanstack/react-query` sat in `package.json` for a long time without a single import, and was removed rather than left to look like the house pattern. Adding one back is a decision to take on purpose, not by reaching for a dependency that happens to be installed.

## 14. Project structure

```
app/
  (public)/             Route group, no URL segment: home, catalogue, listes-de-livres,
                        dernieres-infos, nous-connaitre…, and auth/ (sign-in, password flows).
                        Its layout owns the decorative background the admin never renders
  admin/                Authenticated back office
  api/                  Route handlers (REST + audio + stats + cron + Polly/Google Books)
  generated/prisma/     Generated Prisma client
  sitemap.ts robots.ts  SEO surface
components/             Shared components, UI kit, admin kit, email templates, aide/ (PDF + print button)
content/aide/           Mode d'emploi source: one Markdown file per section, plus images/
hooks/                  React hooks (entity search, audio upload/zip, activity guard, toasts…)
lib/
  audio/                Bucket access, naming, state cache, corbeille, durations
  audit/                Prisma-extension audit trail, retention, labels
  auth/                 withAuth / withAdmin guards
  books/ orders/ assignments/ users/ payments/ news/   Domain helpers
  email/                sendEmail chokepoint + templated senders
  aide.ts aide-slug.ts aide-blocks.ts aide-images.ts aide-image-size.ts aide-search.ts aide-pdf.ts   Mode d'emploi
  search.ts search-normalize.ts search-query.ts search-suggest.ts search-rescue.ts   Admin search engine
  billing.ts pricing.ts pricing-sync.ts statusSync.ts stats.ts cotisation.ts
  cache-tags.ts revalidate-public.ts revalidate-admin.ts concurrency.ts feature-flags.ts
prisma/                 schema.prisma, migrations, seed, dev-claude-user
scripts/                Audio audits, backfills, probes, aide screenshots, one-off maintenance
types/                  models / api / shared barrels
proxy.ts                Auth gating + forced password change
prisma.config.ts        Prisma 7 config (adapter-pg, migrations path)
vercel.json             Cron schedules
```

## 15. Getting started

Requires **Node.js**, **pnpm 10.9+**, and a **PostgreSQL** database. **Python** is needed only for `pnpm aide:optimize` / `aide:annotate`.

```bash
pnpm install
cp .env.example .env        # fill in values (see below)
pnpm db:deploy              # builds the schema from prisma/migrations
pnpm prisma db seed         # optional
pnpm dev                    # http://localhost:3000
```

Run one dev server at a time. If something already answers on port 3000, that is the dev
server: use it instead of starting another. A second `next dev` fights the first over `.next/`
and ends up on another port, or doesn't start at all. `next dev` reloads edits by itself, so a
code change doesn't need a restart. The one known exception: a Tailwind class used for the first
time while it runs gets no CSS until the next start.

## 16. Environment variables

```bash
DATABASE_URL=              # PostgreSQL. On Supabase: port 6543, pgbouncer transaction mode
DIRECT_URL=                # Supabase port 5432, session mode — used by the Prisma CLI
                           # and by every script in scripts/ (see scripts/db-url.ts)

NEXTAUTH_URL=
NEXTAUTH_SECRET=

APP_NAME=                  # branding in transactional emails
APP_URL=                   # absolute links in emails

# Backblaze B2 (S3-compatible API) — the audio corpus
S3_AUDIO_BUCKET=           # B2 bucket name
S3_ENDPOINT=               # e.g. https://s3.eu-central-003.backblazeb2.com (bare host also accepted)
S3_REGION=                 # must match the endpoint, e.g. eu-central-003
S3_ACCESS_KEY_ID=          # B2 application keyID
S3_SECRET_ACCESS_KEY=      # B2 applicationKey (shown once at creation)
S3_AUDIO_PREFIX=           # optional, restricts audits/listings to one prefix

AWS_ACCESS_KEY_ID=         # AWS Polly (falls back for S3_* if those are unset)
AWS_SECRET_ACCESS_KEY=
AWS_REGION=

BLOB_READ_WRITE_TOKEN=     # Vercel Blob — Polly blurbs and small upload-audio clips only
GOOGLE_BOOKS_API_KEY=      # catalogue metadata lookup
RESEND_API_KEY=            # transactional email
RESEND_FROM_EMAIL=
REVIEW_ESCALATION_EMAIL=   # recipient for blocked duplicate fusions
CRON_SECRET=               # required, or the /api/cron/* routes refuse

# Local development only
DEV_AUTH_BYPASS=           # "true" enables /auth/dev-signin (with NODE_ENV=development and a local DB)
PRISMA_QUERY_LOG=          # "true" logs every query in development
```

Scripts read a few more of their own: `MIGRATE_DEPLOY_HOST` (`db:deploy` against a remote host), `SEED_RESET=true` (lets the seed wipe a database holding real-looking data), `DEV_USER_ALLOW_HOST` (`dev:claude-user` on a named non-local host), `AIDE_BASE_URL` / `AIDE_USER` / `AIDE_PASSWORD` (`aide:shots`, default the local dev account) and `A11Y_BASE_URL` / `A11Y_SHOTS` (`a11y:check`).

> ⚠️ Keep AWS and B2 credentials server-side only — never expose them via `NEXT_PUBLIC_`. All S3 and email operations happen on the server; the browser only ever receives expiring presigned URLs.

The bucket also needs a **CORS rule allowing `PUT` from the site origins**, or every browser upload fails at preflight:

```bash
pnpm tsx scripts/set-audio-cors.ts
```

## 17. Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` | `prisma generate`, then the mode d'emploi PDF (`scripts/build-aide-pdf.ts`), then the Next.js build |
| `pnpm start` | Serve the production build |
| `pnpm lint` | ESLint |
| `pnpm prisma db seed` | Seed the database |
| `pnpm db:migrate` / `pnpm db:deploy` | Create / apply a migration — see « Schema changes » below |
| `pnpm aide:check` | Fails if an `AideLink` points at a mode d'emploi section that doesn't exist, or a search synonym finds nothing (not run by the build) |
| `pnpm aide:pdf` | Renders the mode d'emploi PDF by hand (the build does it too) |
| `pnpm aide:shots` | Recaptures the mode d'emploi screenshots by driving the app |
| `pnpm aide:optimize` | Compresses those screenshots (keeps the generated PDF under Vercel's response cap) |
| `pnpm aide:annotate` | Draws the numbered markers some sections reference in prose |
| `pnpm a11y:check` | axe-core (WCAG 2.2 AA) on every public page: light, dark, forced colours, phone with the largest text settings. Needs the dev server; `A11Y_SHOTS=<dir>` keeps a screenshot of each pass |

### Audio maintenance (`scripts/`)

Every script that opens its own database connection reads `DIRECT_URL` first, via `scriptDatabaseUrl()` (`scripts/db-url.ts`) — the session pooler, not the transaction one. Use it in anything new rather than reading `process.env.DATABASE_URL` yourself. (`audio-manage.e2e.ts` is the exception, and on purpose: it drives the *app's* client and asserts that its `DATABASE_URL` points at localhost before touching anything. The pure test/config scripts open no connection at all.)

| Script | Writes? | Description |
|---|---|---|
| `sync-audio-links.ts` | DB only | Full reconciliation: bucket ↔ `Book.audio_filepath`. Sets `audioLinkStatus` / `audioTrackCount` / `audioSizeKb` / `audioCheckedAt` and rebuilds `OrphanAudioFolder`. **Nothing in the bucket is touched.** `--dry-run` supported. Follow a full run with `backfill-order-costs.ts`. |
| `backfill-audio-durations.ts` | DB only | Measures every book that has audio but no duration, from header bytes. Safe to interrupt and re-run. `--dry-run`, `--limit=N`, `--all`. |
| `backfill-audio-paths.ts` | DB only | Rewrites the legacy NAS path (`T:\2022\…`) to the bucket prefix; snapshots the original into `AudioFilepathBackup` in the same transaction. Idempotent. |
| `backfill-order-costs.ts` | DB only | Re-tarifies unbilled demandes on the recording weight. `--apply`. |
| `backfill-order-events.ts`, `backfill-assignment-events.ts` | DB only | One `CREATED` row per pre-existing demande/attribution so the stats metrics don't reset on deploy. `--apply`. |
| `audit-audio-files.ts` | no | Read-only audit of the bucket against the catalogue, folder by folder; derives which join rule actually explains the data. Writes CSVs to `./audio-audit`. |
| `probe-audio-durations.ts` | no | Census, sampling, `--audit-estimate`, `--validate`. Safe to point at production. |
| `report-damaged-audio.ts` | no | Books whose tracks are still unreadable when asked again, ranked by share of the recording affected. |
| `report-large-books.ts` | no | Books split across an unusual number of files, counted from the bucket rather than the cache. |
| `compare-audio-folders.ts` | no | Do two books' folders hold the same recording? Compares every track's size in order — filenames are shown but are not the test. |
| `inspect-audio-duration-state.ts`, `peek-audio-paths.ts`, `verify-audio-link.ts` | no | Read-only diagnostics. |
| `purge-apple-double.ts` | bucket | Removes AppleDouble stubs. Three independent checks; `--confirm` required. |
| `delete-duplicate-book.ts` | DB only | Deletes a duplicate record whose twin holds a byte-identical folder; refuses one carrying demandes or attributions. Leaves the folder to `/admin/audio-orphelins`. `--confirm`. |
| `set-audio-cors.ts` | bucket config | Sets the CORS rule the browser uploads need. |
| `audio-match-rules.test.ts`, `audio-naming.test.ts` | no | Filename-matching and upload-naming tests. No network, no DB. |
| `audio-manage.e2e.ts` | scratch prefix | End-to-end check of delete/restore/`FOLDER_EMPTY` against the real bucket, in its own scratch prefix. |
| `book-deletion.e2e.ts` | local DB + bucket | End-to-end check of book deletion and its three audio dispositions. |

### Other scripts (`scripts/`)

| Script | Writes? | Description |
|---|---|---|
| `backfill-order-closure-dates.ts` | DB only | Fills in the closure date of demandes attached to a facture (the facture's « Livraison » column). |
| `diag-audit-restore.ts` | no | Why a recorded deletion refuses to restore from the journal. SELECT only, safe on production. |
| `search-normalize.test.ts` | no | Typographic folding tests. No network, no DB. |
| `search.e2e.ts`, `search-fold.e2e.ts`, `search-suggest.e2e.ts` | no | Read-only checks of the admin search against a real database: apostrophes, the accent-insensitive person search, the « Vouliez-vous dire … ? » suggestions. |
| `capture-aide-screenshots.mjs`, `optimize-aide-images.py`, `annotate-aide-screenshots.py`, `redact-aide-screenshots.py`, `aide-ocr.ps1` | `content/aide/images/` | Mode d'emploi screenshots: capture, compress, annotate, and blank out personal details (located by Windows' built-in OCR). |
| `convert-user-guide.py` | the folders it is given | One-off conversion of the original Word guide into per-section Markdown plus extracted images — how `content/aide/` was seeded. |
| `check-a11y.mjs`, `check-aide-links.ts`, `build-aide-pdf.ts`, `migrate.ts`, `db-url.ts` | — | Behind `pnpm a11y:check`, `aide:check`, `aide:pdf`, `db:migrate` / `db:deploy`, and the shared `DIRECT_URL` helper. |

### Signing in locally

There is a permanent local dev account (`claude@eca.test`), a `super_admin`/`informaticien`, created by the seed and re-provisioned with `pnpm dev:claude-user`. That script upserts only that one user and refuses to run against anything but a local database.

### Schema changes

Migrations are tracked by Prisma since the 2026-09-21 baseline: `prisma/migrations/0_baseline` is the whole schema as of that day, and everything before it is kept, frozen, in `prisma/migrations_archive/`. Go through the guarded scripts rather than `prisma migrate` directly:

```bash
pnpm db:migrate --name <name>   # write the migration SQL, apply nothing — read it
pnpm db:migrate                 # apply it to the local database
```

In production, check with `pnpm prisma migrate status`, then apply with `MIGRATE_DEPLOY_HOST=<host> pnpm db:deploy`. Nothing applies migrations automatically. `scripts/migrate.ts` refuses to run `migrate dev` (which can offer to reset a database) against anything but a local host. Don't use `prisma db push`: it changes the schema without a migration, which is how the history drifted before.

Some objects can't be expressed in `schema.prisma` — a partial unique index, a CHECK constraint, the search functions, trigger and materialized view. They're listed in Part 2 of the baseline and are changed only in hand-edited migrations. `prisma.config.ts` points the CLI at `DIRECT_URL`.

## 18. Deployment

Deployed on **Vercel**. `pnpm build` runs `prisma generate` and renders the mode d'emploi PDF before the Next.js build. Before a release:

- set `DATABASE_URL`, `DIRECT_URL` and every integration credential in the Vercel project, `CRON_SECRET` included;
- apply pending migrations with `pnpm db:deploy` (see « Schema changes » above);
- confirm the B2 CORS rule still lists the deployment origin — a new preview domain cannot upload without it.

The production database is a **Supabase free tier**: 500 MB, and it flips to read-only past that. The audit-trail retention and the corbeille purge exist because of that ceiling; don't raise their windows without checking the headroom.

## 19. Status

Internal project built pro bono for ECA. Not open for external contribution.
