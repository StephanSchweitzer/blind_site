'use client';

import React, { useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { IntentLink } from '@/components/admin/IntentLink';
import Image from 'next/image';
import { Menu, X, ChevronDown, HelpCircle, LogOut, ArrowUpRight } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import { confirmLeavingPage } from '@/components/userWarnIfUnsavedChanges';
import { ThemeToggle } from '@/components/ThemeToggle';
import { QuickSearch, type QuickSearchPage } from '@/components/admin/QuickSearch';
import { SECTION_ICONS, sectionAccent } from '@/components/admin/section-icons';

interface NavItem {
    href: string;
    // Also the key of its icon in SECTION_ICONS.
    label: string;
    // Small heading the item sits under inside its menu; consecutive items share it.
    section?: string;
    // One line under the label, for a link that doesn't do what its neighbours do.
    hint?: string;
    // Leaves the back office (the public site): drawn with an outgoing arrow.
    leavesAdmin?: boolean;
}

interface NavGroup {
    label: string;
    items: NavItem[];
}

const navGroups: NavGroup[] = [
    {
        label: 'Livres',
        items: [
            { href: '/admin/books', label: 'Catalogue' },
            { href: '/admin/genres', label: 'Genres' },
            { href: '/admin/listes-de-livres', label: 'Listes de livres' },
            { href: '/admin/review', label: 'Doublons' },
            { href: '/admin/audio-orphelins', label: 'Audio orphelin' },
            { href: '/admin/audio-corbeille', label: 'Corbeille audio' },
        ],
    },
    {
        label: 'Gestion',
        items: [
            { href: '/admin/orders', label: 'Demandes' },
            { href: '/admin/assignments', label: 'Attributions' },
            { href: '/admin/bills', label: 'Factures' },
            { href: '/admin/payments', label: 'Paiements' },
            { href: '/admin/post-its', label: 'Post-its' },
            { href: '/admin/stats', label: 'Statistiques' },
        ],
    },
    {
        label: 'Membres',
        items: [
            { href: '/admin/users/auditeurs', label: 'Auditeurs' },
            { href: '/admin/users/lecteurs', label: 'Lecteurs' },
            { href: '/admin/users/bienfaiteurs', label: 'Donateurs' },
            { href: '/admin/users/permanents', label: 'Permanents' },
            { href: '/admin/disponibilites', label: 'Disponibilités' },
        ],
    },
    {
        label: 'Pages',
        items: [
            // Le site public lui-même : on le regarde, on ne le modifie pas ici.
            {
                href: '/',
                label: 'Site principal',
                section: 'Voir le site',
                hint: 'Ce que voient les visiteurs',
                leavesAdmin: true,
            },
            { href: '/admin/news', label: 'Dernières infos', section: 'Modifier les pages' },
            { href: '/admin/site-contact', label: 'Contact', section: 'Modifier les pages' },
            { href: '/admin/team', label: 'Équipe', section: 'Modifier les pages' },
            { href: '/admin/historique', label: 'Historique', section: 'Modifier les pages' },
            { href: '/admin/informations-pratiques', label: 'Infos pratiques', section: 'Modifier les pages' },
            { href: '/admin/nous-rejoindre', label: 'Nous rejoindre', section: 'Modifier les pages' },
        ],
    },
];

/** The section's icon in its colour, as on its dashboard card. */
function NavIcon({ label }: { label: string }) {
    const Icon = SECTION_ICONS[label];
    if (!Icon) return null;
    const colors = sectionAccent(label);
    return (
        <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${colors.bg}`}>
            <Icon className={`h-4 w-4 ${colors.text}`} />
        </span>
    );
}

/**
 * A menu's links, split under small headings where the items carry a
 * `section` (Pages: « Voir le site » apart from « Modifier les pages »).
 * Each block is a labelled group, so a screen reader announces it too.
 */
function MenuLinks({ items, onNavigate, linkClassName, activeHref }: {
    items: NavItem[];
    onNavigate: () => void;
    linkClassName: string;
    /** The link of the page being shown — marked `aria-current` and highlighted. */
    activeHref: string | null;
}) {
    const blocks: { section?: string; items: NavItem[] }[] = [];
    for (const item of items) {
        const last = blocks[blocks.length - 1];
        if (last && last.section === item.section) last.items.push(item);
        else blocks.push({ section: item.section, items: [item] });
    }

    return (
        <>
            {blocks.map((block, index) => (
                <div
                    key={block.section ?? index}
                    role={block.section ? 'group' : undefined}
                    aria-label={block.section}
                    className={index > 0 ? 'border-t border-border pt-1 mt-1' : undefined}
                >
                    {block.section && (
                        <div aria-hidden="true" className="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {block.section}
                        </div>
                    )}
                    {block.items.map((item) => (
                        <IntentLink
                            key={item.href}
                            href={item.href}
                            onClick={onNavigate}
                            aria-current={item.href === activeHref ? 'page' : undefined}
                            className={item.href === activeHref ? `${linkClassName} bg-accent text-foreground font-medium` : linkClassName}
                        >
                            <NavIcon label={item.label} />
                            <span className="flex flex-col">
                                <span>{item.label}</span>
                                {item.hint && <span className="text-xs text-muted-foreground">{item.hint}</span>}
                            </span>
                            {item.leavesAdmin && (
                                <ArrowUpRight className="ml-auto h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                            )}
                        </IntentLink>
                    ))}
                </div>
            ))}
        </>
    );
}

/**
 * The menu link of the page being shown: the exact href, or its parent for a
 * page below it (/admin/listes-de-livres/12 → Listes de livres). « Site
 * principal » (/) is never current here — it leaves the back office.
 */
function currentHref(pathname: string, items: NavItem[]): string | null {
    let best: string | null = null;
    for (const { href } of items) {
        if (href === '/') continue;
        if ((pathname === href || pathname.startsWith(`${href}/`)) && (!best || href.length > best.length)) best = href;
    }
    return best;
}

const BackendNavbar: React.FC = () => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [mobileGroup, setMobileGroup] = useState<number | null>(null);
    // Desktop: the menu opened by its button (click, Enter, Space). With none
    // open, hover opens each one on its own, by CSS. Once one is open, it is
    // the only one: hover moves it to another label, as in a menu bar, instead
    // of opening a second panel over it.
    const [desktopGroup, setDesktopGroup] = useState<number | null>(null);
    const triggerRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const pathname = usePathname() ?? '';
    const { data: session } = useSession();
    const isSuper = session?.user.accessLevel === 'super_admin';

    // Non-super-admins only see "Site principal" and "Dernières infos" (news) in
    // the Pages group, and never the super-admin-only Statistiques entry.
    const visibleGroups = navGroups
        .map((g) => g.label === 'Pages' && !isSuper
            ? { ...g, items: g.items.filter((i) => i.href === '/' || i.href === '/admin/news') }
            : g)
        .map((g) => isSuper
            ? g
            : { ...g, items: g.items.filter((i) => i.href !== '/admin/stats') })
        .filter((g) => g.items.length > 0);

    // What the quick search offers as pages: exactly what this person's
    // navigation shows, plus the two links outside the menus.
    const searchablePages: QuickSearchPage[] = [
        { href: '/admin', label: 'Tableau de bord', group: 'Accueil' },
        ...visibleGroups.flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, group: g.label }))),
        { href: '/admin/aide', label: "Aide (mode d'emploi)", group: 'Aide' },
        { href: '/admin/profile', label: 'Mon compte', group: 'Compte' },
    ];

    const toggleMobileGroup = (index: number) => {
        setMobileGroup((prev) => (prev === index ? null : index));
    };

    const activeHref = currentHref(pathname, visibleGroups.flatMap((g) => g.items));

    const closeAll = () => {
        setIsMenuOpen(false);
        setMobileGroup(null);
        setDesktopGroup(null);
    };

    // Escape closes the open menu and gives focus back to its button, so the
    // keyboard user lands where they were.
    const handleDesktopKeyDown = (index: number) => (e: React.KeyboardEvent) => {
        if (e.key === 'Escape' && desktopGroup === index) {
            e.stopPropagation();
            setDesktopGroup(null);
            triggerRefs.current[index]?.focus();
        }
    };

    // A menu is open and the mouse reaches another label: that one takes over.
    // Focus follows, so Escape and the blur below act on the menu actually
    // shown. Mouse only: a tap fires pointerenter just before its click, and
    // switching there would let the click shut the menu it just opened.
    const handleDesktopPointerEnter = (index: number) => (e: React.PointerEvent) => {
        if (e.pointerType !== 'mouse' || desktopGroup === null || desktopGroup === index) return;
        setDesktopGroup(index);
        triggerRefs.current[index]?.focus({ preventScroll: true });
    };

    // Focus leaving the menu (Tab past its last link, a click elsewhere) closes it.
    const handleDesktopBlur = (index: number) => (e: React.FocusEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDesktopGroup((open) => (open === index ? null : open));
        }
    };

    // Same gesture as the button on « Mon compte »: ask first if a form is unsaved.
    const handleSignOut = async () => {
        closeAll();
        if (await confirmLeavingPage()) void signOut({ callbackUrl: '/auth/signin' });
    };

    return (
        // id : cible du lien d'évitement « Aller à la navigation » (components/SkipLinks.tsx).
        // Surtout pas « navigation-principale » : c'est la marque du site public
        // dans app/globals.css, qui y attache la taille de texte agrandie.
        <nav
            id="navigation-back-office"
            tabIndex={-1}
            aria-label="Navigation du back-office"
            className="sticky top-0 z-50 bg-card border-b border-border shadow-sm"
        >
            <div className="max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex items-center justify-between gap-4 h-16">
                    {/* Brand — « Arbre Rose », le nom que l'équipe donne au
                        back-office, avec l'arbre qu'elle a choisi pour lui.
                        L'image est décorative : le nom est écrit à côté. */}
                    <IntentLink
                        href="/admin"
                        onClick={closeAll}
                        className="flex items-center gap-2 whitespace-nowrap"
                    >
                        <Image src="/arbre_rose.png" alt="" aria-hidden="true" width={226} height={237} className="h-10 w-auto" priority />
                        <span className="text-xl font-bold bg-gradient-to-r from-pink-500 to-rose-600 dark:from-pink-300 dark:to-rose-400 bg-clip-text text-transparent tracking-wide">
                            Arbre Rose
                        </span>
                    </IntentLink>

                    {/* The full bar needs ~1280 px (menus, search, Aide, Mon compte,
                        Déconnexion, theme): below xl it switches to the ☰ menu
                        rather than overflowing. Measured, not guessed — re-check
                        at 1280 px before adding anything to it. */}
                    {/* Desktop navigation — dropdowns that open on hover, and on
                        their button for the keyboard (Enter/Space; Escape closes).
                        Each label used to be a bare <span>: Tab went from the
                        brand straight to the search, and the ~23 section links
                        were out of keyboard reach. A panel stays `invisible`
                        until opened, so its links are only tabbable once the
                        user has asked for that menu — not 23 extra Tab stops.
                        Every panel stays mounted, hidden by CSS only, so Next
                        counts all ~25 links as visible and would prefetch each
                        on every page load — one proxy run (with its DB read)
                        plus a page render apiece. Every link of this bar is an
                        IntentLink instead, as in the dashboard and the lists:
                        it prefetches only once the pointer rests on it
                        (components/admin/IntentLink.tsx). */}
                    <div className="hidden xl:flex items-center gap-1 flex-1">
                        {visibleGroups.map((group, index) => {
                            const open = desktopGroup === index;
                            // One menu already open: hover no longer opens the
                            // others by CSS (it moves the open one instead).
                            const anotherOpen = desktopGroup !== null && !open;
                            const holdsCurrent = group.items.some((i) => i.href === activeHref);
                            const panelId = `menu-${group.label.toLowerCase()}`;
                            return (
                                <div
                                    key={group.label}
                                    className="relative group"
                                    onKeyDown={handleDesktopKeyDown(index)}
                                    onBlur={handleDesktopBlur(index)}
                                    onPointerEnter={handleDesktopPointerEnter(index)}
                                >
                                    <button
                                        type="button"
                                        ref={(el) => { triggerRefs.current[index] = el; }}
                                        onClick={(e) => {
                                            // Safari doesn't focus a button on click; without
                                            // focus, no blur would close the menu on a click
                                            // elsewhere.
                                            e.currentTarget.focus();
                                            setDesktopGroup(open ? null : index);
                                        }}
                                        aria-expanded={open}
                                        aria-controls={panelId}
                                        className={`flex items-center gap-2 px-3 py-2 rounded-md font-medium select-none hover:text-foreground hover:bg-accent transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                            holdsCurrent || open ? 'text-foreground bg-accent' : 'text-foreground/80'
                                        }`}
                                    >
                                        {group.label}
                                        <ChevronDown
                                            size={14}
                                            aria-hidden="true"
                                            className={`opacity-70 transition-transform duration-100 ${
                                                open ? 'rotate-180' : anotherOpen ? '' : 'group-hover:rotate-180'
                                            }`}
                                        />
                                    </button>

                                    {/* pt-2 keeps a hover bridge between trigger and panel */}
                                    <div
                                        id={panelId}
                                        className={`absolute top-full left-0 z-50 pt-2 transition-[opacity,transform] duration-100 ease-out ${
                                            open
                                                ? 'visible opacity-100 translate-y-0'
                                                : anotherOpen
                                                  ? 'invisible opacity-0 -translate-y-1'
                                                  : 'invisible opacity-0 -translate-y-1 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0'
                                        }`}
                                    >
                                        <div className="min-w-[220px] bg-popover border border-border rounded-lg shadow-xl overflow-hidden">
                                            <MenuLinks
                                                items={group.items}
                                                onNavigate={closeAll}
                                                activeHref={activeHref}
                                                linkClassName="flex items-center gap-3 px-4 py-3 text-foreground/80 hover:bg-accent hover:text-foreground transition-colors duration-100 focus-visible:outline-none focus-visible:bg-accent focus-visible:text-foreground"
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Rendered ONCE, at every width: it owns the Ctrl+K listener,
                        and two copies would each toggle the box — open, then shut. */}
                    <div className="ml-auto xl:ml-0">
                        <QuickSearch pages={searchablePages} />
                    </div>

                    {/* Desktop right-aligned actions */}
                    <div className="hidden xl:flex items-center gap-3">
                        <IntentLink
                            href="/admin/aide"
                            onClick={closeAll}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-md text-foreground/80 font-medium hover:text-foreground hover:bg-accent transition-colors duration-100"
                        >
                            <HelpCircle className="h-4 w-4" aria-hidden="true" />
                            Aide
                        </IntentLink>
                        <IntentLink
                            href="/admin/profile"
                            onClick={closeAll}
                            className="whitespace-nowrap px-4 py-2 rounded-md text-foreground/80 font-medium hover:text-foreground hover:bg-accent transition-colors duration-100"
                        >
                            Mon compte
                        </IntentLink>
                        <button
                            type="button"
                            onClick={handleSignOut}
                            className="flex items-center gap-1.5 whitespace-nowrap px-3 py-2 rounded-md border border-border text-foreground/80 font-medium hover:text-foreground hover:bg-accent transition-colors duration-100"
                        >
                            <LogOut className="h-4 w-4" aria-hidden="true" />
                            Déconnexion
                        </button>
                        <ThemeToggle />
                    </div>

                    {/* Mobile actions */}
                    <div className="flex items-center gap-2 xl:hidden">
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={() => setIsMenuOpen((open) => !open)}
                            aria-label="Ouvrir le menu"
                            aria-expanded={isMenuOpen}
                            className="h-11 w-11 flex items-center justify-center rounded-lg text-foreground hover:bg-accent transition-colors duration-100"
                        >
                            {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
                        </button>
                    </div>
                </div>

                {/* Mobile menu — click-toggled dropdowns */}
                {isMenuOpen && (
                    <div className="xl:hidden pb-4 space-y-1">
                        {visibleGroups.map((group, index) => (
                            <div key={group.label}>
                                <button
                                    type="button"
                                    onClick={() => toggleMobileGroup(index)}
                                    aria-expanded={mobileGroup === index}
                                    className="w-full flex items-center justify-between min-h-11 px-4 py-2.5 rounded-lg text-foreground font-medium hover:bg-accent transition-colors duration-100"
                                >
                                    <span>{group.label}</span>
                                    <ChevronDown
                                        size={16}
                                        className={`transition-transform duration-100 ${mobileGroup === index ? 'rotate-180' : ''}`}
                                    />
                                </button>
                                {mobileGroup === index && (
                                    <div className="pl-4 mt-1 mb-2 space-y-1 border-l-2 border-border ml-3">
                                        <MenuLinks
                                            items={group.items}
                                            onNavigate={closeAll}
                                            activeHref={activeHref}
                                            linkClassName="flex items-center gap-3 min-h-11 px-4 py-2.5 rounded-lg text-foreground/80 hover:bg-accent hover:text-foreground transition-colors duration-100"
                                        />
                                    </div>
                                )}
                            </div>
                        ))}
                        <IntentLink
                            href="/admin/aide"
                            onClick={closeAll}
                            className="flex items-center gap-2 min-h-11 px-4 py-2.5 rounded-lg text-foreground/80 font-medium hover:bg-accent hover:text-foreground transition-colors duration-100"
                        >
                            <HelpCircle className="h-4 w-4" aria-hidden="true" />
                            Aide
                        </IntentLink>
                        <IntentLink
                            href="/admin/profile"
                            onClick={closeAll}
                            className="flex items-center min-h-11 px-4 py-2.5 rounded-lg text-foreground/80 font-medium hover:bg-accent hover:text-foreground transition-colors duration-100"
                        >
                            Mon compte
                        </IntentLink>
                        <button
                            type="button"
                            onClick={handleSignOut}
                            className="w-full flex items-center gap-2 min-h-11 px-4 py-2.5 rounded-lg text-foreground/80 font-medium hover:bg-accent hover:text-foreground transition-colors duration-100"
                        >
                            <LogOut className="h-4 w-4" aria-hidden="true" />
                            Déconnexion
                        </button>
                    </div>
                )}
            </div>
        </nav>
    );
};

export default BackendNavbar;