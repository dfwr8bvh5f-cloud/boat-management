import Link from "next/link";
import Image from "next/image";
import { Settings, Users } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTranslator } from "@/lib/i18n/locale";
import { NotificationPrompt } from "@/components/notification-prompt";
import { HeaderNavLink } from "@/components/header-nav-link";
import { ChristmasSnow, SantaBeard, SantaHat } from "@/components/christmas-header-decor";
import { DocumentViewerProvider } from "@/components/document-viewer";
import { NewYearFireworks, PartyBlower, PartyHat, Glasses2027 } from "@/components/new-year-header-decor";
import { isChristmasSeason, isNewYearSeason } from "@/lib/seasonal";
import { todayLocalISO } from "@/lib/date-format";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const { t, locale } = await getTranslator();
  const today = todayLocalISO();
  const christmas = isChristmasSeason(today);
  const newYear = isNewYearSeason(today);
  const decorated = christmas || newYear; // both use the same enlarged logo slot

  let myBoatName: string | null = null;

  const supabase = await createClient();

  if (profile.boat_id) {
    const { data: boat } = await supabase
      .from("boats")
      .select("name")
      .eq("id", profile.boat_id)
      .single();
    myBoatName = boat?.name ?? null;
  }

  const roleLabel: Record<string, string> = {
    management: t("role_short_management"),
    captain: t("role_short_captain"),
    owner: t("role_short_owner"),
  };

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header
        className="fleet-hero-gradient relative overflow-hidden pt-[env(safe-area-inset-top)] text-fleet-paper print:hidden"
      >
        {christmas && <ChristmasSnow />}
        {newYear && <NewYearFireworks />}
        <div className="relative mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-4">
              <div className={`relative shrink-0 ${decorated ? "mt-4 h-12 w-12" : ""}`}>
                <Image
                  src="/mys-logo-white.png"
                  alt=""
                  width={40}
                  height={40}
                  className={`block object-contain ${decorated ? "h-12 w-12" : "h-9 w-9"}`}
                />
                {christmas && (
                  <>
                    <SantaBeard />
                    <SantaHat />
                  </>
                )}
                {newYear && (
                  <>
                    <PartyHat />
                    <PartyBlower />
                    <Glasses2027 />
                  </>
                )}
              </div>
              <div className="h-9 w-px shrink-0 bg-fleet-paper/20" />
              <div className="text-end">
                <Link href="/" className="whitespace-nowrap font-brand text-xl font-light tracking-[0.08em] sm:text-2xl">
                  {t("app_title")}
                </Link>
                <div className="mt-0.5 text-xs leading-tight text-fleet-paper/70">{roleLabel[profile.role]}</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/settings"
                aria-label={t("nav_settings")}
                title={t("nav_settings")}
                className="rounded-lg border border-fleet-brass/40 p-2 text-fleet-paper/80 hover:bg-white/10"
              >
                <Settings size={16} />
              </Link>
            </div>
          </div>

          <nav className="flex items-center gap-4 text-sm font-medium text-fleet-paper/70">
            {profile.role === "management" ? (
              <>
                <HeaderNavLink href="/boats" match={["/boats"]} className="py-1.5">
                  {t("nav_all_boats")}
                </HeaderNavLink>
                <HeaderNavLink href="/mys" match={["/mys"]} className="py-1.5">
                  {t("nav_mys")}
                </HeaderNavLink>
                <HeaderNavLink
                  href="/users"
                  match={["/users"]}
                  aria-label={t("nav_users")}
                  title={t("nav_users")}
                  className="-m-2 p-2"
                >
                  <Users size={16} />
                </HeaderNavLink>
              </>
            ) : profile.boat_id ? (
              <HeaderNavLink href={`/boats/${profile.boat_id}`} match={[`/boats/${profile.boat_id}`]} className="py-1.5">
                {myBoatName ?? t("my_boat_fallback")}
              </HeaderNavLink>
            ) : null}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <NotificationPrompt locale={locale} />
        <DocumentViewerProvider locale={locale}>{children}</DocumentViewerProvider>
      </main>
    </div>
  );
}
