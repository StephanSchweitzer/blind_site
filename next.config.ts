import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    /**
     * Le mode d'emploi (`content/aide/*.md`) est lu au disque par lib/aide.ts.
     * /admin/aide est prérendu, donc le contenu part déjà dans le HTML — mais
     * le tracing ne suit pas un chemin construit à l'exécution, et la moindre
     * bascule en rendu dynamique laisserait le dossier hors du déploiement.
     * On l'inclut explicitement plutôt que de le découvrir en production.
     */
    outputFileTracingIncludes: {
        '/admin/aide': ['./content/aide/**'],
        '/admin/aide/[slug]': ['./content/aide/**'],
        // Les captures sont lues au disque a chaque requete par la route gardee.
        '/admin/aide/images/[name]': ['./content/aide/images/**'],
        // Le PDF rendu par `pnpm build` (lib/aide-pdf.ts). Le reste sert au
        // rendu de repli, qui lit le Markdown, les captures, le logo et l'arbre
        // au disque ; `public/` part sur le CDN, pas dans la fonction, sauf à
        // l'inclure ici.
        '/admin/aide/pdf': [
            './generated/mode-d-emploi.pdf',
            './content/aide/**',
            './public/eca_logo_facture.png',
            './public/arbre_rose.png',
        ],
    },
    /**
     * The « listes de livres » pages used to live under /coups-de-coeur (and
     * /admin/manage_coups_de_coeur, /api/coups-de-coeur). The public one was in
     * the sitemap and has been indexed, so the old paths have to keep
     * resolving: 308 preserves the method and body, which matters for the API.
     *
     * These are permanent — keep them. Search results, printed documents and
     * mail sent before the rename all point at the old URL.
     *
     * Each prefix needs BOTH an exact rule and a `:path+` (one-or-more) rule.
     * A single `:path*` looks tempting but matches the bare path with an empty
     * segment, and the destination then compiles to a trailing slash —
     * /admin/listes-de-livres/ — which Next immediately strips again under the
     * default trailingSlash: false. That is a redirect loop, not a redirect.
     *
     * NEVER let a source equal its own destination here: bulk find-and-replace
     * over this repo's paths has already turned these sources into self-
     * redirects once, which takes the whole page down with ERR_TOO_MANY_REDIRECTS.
     */
    async redirects() {
        return [
            {
                source: '/coups-de-coeur',
                destination: '/listes-de-livres',
                permanent: true,
            },
            {
                source: '/admin/manage_coups_de_coeur',
                destination: '/admin/listes-de-livres',
                permanent: true,
            },
            {
                source: '/admin/manage_coups_de_coeur/:path+',
                destination: '/admin/listes-de-livres/:path+',
                permanent: true,
            },
            {
                source: '/api/coups-de-coeur',
                destination: '/api/listes-de-livres',
                permanent: true,
            },
            {
                source: '/api/coups-de-coeur/:path+',
                destination: '/api/listes-de-livres/:path+',
                permanent: true,
            },
            // Les post-its du tableau de bord sont devenus les annonces (2026-12-16).
            // Le query string suit tout seul ; « etat=termines » n'existe plus et
            // retombe sur « En cours », ce qui est sans danger.
            {
                source: '/admin/post-its',
                destination: '/admin/annonces',
                permanent: true,
            },
            // The « Formulaire d'adhésion » placeholder was removed rather than
            // left promising a form that did not exist. A bookmark, or a link
            // typed into editable content, lands on the page it was reached
            // from. Temporary (307), not permanent: a real form may take the
            // address back one day, and browsers cache a 308 for good.
            {
                source: '/formulaire-adhesion',
                destination: '/nous-rejoindre',
                permanent: false,
            },
        ];
    },
};

export default nextConfig;
