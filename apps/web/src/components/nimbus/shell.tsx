"use client";

import { useQuery } from "@tanstack/react-query";
import {
  EyeOff,
  Download,
  Ellipsis,
  Folder,
  Heart,
  Image as ImageIcon,
  Layers,
  type LucideIcon,
  Map as MapIcon,
  Settings,
  Share,
  Trash2,
  UserRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { importsQuery, meQuery, storageQuery } from "@/lib/queries";
import { UploadsContext } from "@/lib/shared-uploads";
import { useUploads } from "@/lib/uploads";
import { useShortcut } from "@/lib/use-shortcut";
import { LoadError } from "./load-error";
import { Logo } from "./logo";
import { StorageMeter } from "./storage-meter";
import { ToastProvider } from "./toast";
import { ProcessPopup } from "./process-popup";

type Item = { href: string; label: string; icon: LucideIcon };

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "photos",
    items: [
      { href: "/", label: "library", icon: ImageIcon },
      { href: "/favorites", label: "favorites", icon: Heart },
      { href: "/albums", label: "albums", icon: Layers },
      { href: "/people", label: "people", icon: UserRound },
      { href: "/map", label: "map", icon: MapIcon },
      { href: "/archive", label: "archive", icon: EyeOff },
      { href: "/trash", label: "trash", icon: Trash2 },
    ],
  },
  { label: "drive", items: [{ href: "/drive", label: "files", icon: Folder }] },
  {
    label: "other",
    items: [
      { href: "/shares", label: "shares", icon: Share },
      { href: "/import", label: "import", icon: Download },
      { href: "/settings", label: "settings", icon: Settings },
    ],
  },
];
const ITEMS = GROUPS.flatMap((group) => group.items);
const MOBILE = ["/", "/albums", "/drive"].map((href) => ITEMS.find((item) => item.href === href)!);
const MORE = ITEMS.filter((item) => !MOBILE.includes(item));

const TAB =
  "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-pill text-caption font-semibold text-text-muted transition aria-[current]:bg-accent-soft aria-[current]:text-accent-text";

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const me = useQuery(meQuery);
  const loggedOut = me.data ? !me.data.user : false;

  useEffect(() => {
    if (loggedOut) router.replace("/login");
  }, [loggedOut, router]);

  if (me.isError && !me.data) return <LoadError onRetry={() => me.refetch()} />;
  return me.data?.user ? <SignedIn>{children}</SignedIn> : null;
}

function SignedIn({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  // Disimpan di sini supaya upload tetap berjalan saat pindah halaman.
  const uploads = useUploads();
  const storage = useQuery(storageQuery).data;
  const importing = useQuery(importsQuery).data?.some((run) => run.status === "running");
  useShortcut("/", () => {
    const bar = [...document.querySelectorAll<HTMLInputElement>("input[data-library-search]")].find(
      (input) => input.offsetParent,
    );
    if (bar) bar.focus();
    else router.push("/");
  });

  const isCurrent = ({ href }: Item) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const current = (item: Item) => (isCurrent(item) ? ("page" as const) : undefined);
  const iconColor = () => "text-accent";

  return (
    <UploadsContext value={uploads}>
      <ToastProvider dock={<ProcessPopup uploads={uploads} />}>
        <nav
          aria-label={t("nav.main")}
          className="panel fixed inset-y-3 left-3 z-20 hidden w-18 flex-col gap-1 overflow-y-auto rounded-xl p-3 [scrollbar-width:none] md:flex lg:w-59"
        >
          <div className="mb-1 flex items-center gap-2 px-1 lg:px-2">
            <Logo className="size-9 shrink-0 text-accent" />
            <span className="hidden text-subtitle font-bold tracking-[-0.045em] text-text lg:inline">Nimbus</span>
          </div>
          {GROUPS.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <p className="hidden px-3 pt-2 text-caption font-bold tracking-[0.08em] text-text-muted uppercase lg:block">
                {t(`nav.${group.label}`)}
              </p>
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={current(item)}
                  aria-label={t(`nav.${item.label}`)}
                  title={t(`nav.${item.label}`)}
                  className="flex min-h-10 items-center justify-center gap-3 rounded-pill px-3 text-small font-medium transition hover:bg-text/6 aria-[current]:bg-accent-soft aria-[current]:font-bold aria-[current]:text-accent-text lg:justify-start"
                >
                  <item.icon className={`size-5 shrink-0 ${iconColor()}`} aria-hidden />
                  <span className="hidden lg:inline">{t(`nav.${item.label}`)}</span>
                  {item.href === "/import" && importing && (
                    <span className="ml-auto hidden text-caption font-semibold text-accent-text lg:inline">
                      {t("import.running")}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          ))}
          {storage && (
            <div className="mt-auto hidden flex-col gap-2 px-3 pt-4 pb-1 lg:flex">
              <StorageMeter storage={storage} />
            </div>
          )}
        </nav>

        {children}

        <nav
          aria-label={t("nav.main")}
          className="panel fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] left-3 z-20 grid h-16 grid-cols-4 items-center rounded-xl px-1 md:hidden"
        >
          {MOBILE.map((item) => (
            <Link key={item.href} href={item.href} aria-current={current(item)} className={TAB}>
              <item.icon className="size-6" aria-hidden />
              {t(`nav.${item.label}`)}
            </Link>
          ))}
          <button
            type="button"
            popoverTarget="more-menu"
            aria-current={MORE.some(isCurrent) ? "true" : undefined}
            className={TAB}
          >
            <Ellipsis className="size-6" aria-hidden />
            {t("common.more")}
          </button>
        </nav>
        <div
          id="more-menu"
          popover="auto"
          className="fixed inset-auto right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] m-0 w-56 rounded-lg border border-border bg-surface p-2 text-text shadow-float md:hidden"
          onClick={(event) => event.currentTarget.hidePopover()}
        >
          {MORE.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={current(item)}
              className="flex min-h-11 items-center gap-3 rounded-pill px-3 text-small font-medium aria-[current]:bg-accent-soft aria-[current]:font-bold aria-[current]:text-accent-text"
            >
              <item.icon className={`size-5 ${iconColor()}`} aria-hidden />
              {t(`nav.${item.label}`)}
            </Link>
          ))}
        </div>

      </ToastProvider>
    </UploadsContext>
  );
}

type PageProps = { title: ReactNode; back?: { href: string; label: string }; meta?: string; actions?: ReactNode; scrubber?: boolean; children: ReactNode };

export function Page({ title, back, meta, actions, scrubber, children }: PageProps) {
  return (
    <>
      <header className="panel fixed top-3 right-3 left-3 z-20 flex h-17 items-center gap-2 rounded-xl px-4 md:left-24 lg:left-65">
        {back && (
          <Link
            href={back.href}
            aria-label={back.label}
            title={back.label}
            className="-ml-2 grid size-10 shrink-0 place-items-center rounded-pill text-accent hover:bg-accent-soft"
          >
            <ChevronLeft className="size-6" aria-hidden />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="flex min-w-0 text-title font-extrabold tracking-[-0.02em] [&>*:first-child]:truncate">{title}</h1>
          {meta && <p className="truncate text-caption font-semibold text-text-muted tabular-nums">{meta}</p>}
        </div>
        {actions}
      </header>
      <main className={`px-3 pt-23 pb-32 md:pl-24 lg:pl-65 ${scrubber ? "md:pr-16" : ""}`}>{children}</main>
    </>
  );
}
