import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { loadToday, saw, type TodayData } from "./lib/data";
import { headerDate, localHour } from "./lib/time";
import { Icon, ToastProvider, useOnline, useToast, useWide } from "./components/ui";
import { SignIn } from "./screens/SignIn";
import { Logo } from "./components/Logo";
import { Today } from "./screens/Today";
import { Commitments } from "./screens/Commitments";
import { CommitmentDetail } from "./screens/CommitmentDetail";
import { CaptureSheet } from "./components/CaptureSheet";
import { SetupCard } from "./components/SetupCard";
import { Settings } from "./screens/Settings";
import { Calendar } from "./screens/Calendar";
import { Growth } from "./screens/Growth";
import { People } from "./screens/People";
import { PersonDetail } from "./screens/PersonDetail";
import { Money } from "./screens/Money";
import { SETUP } from "./demo/view";
import { DEMO } from "./lib/mode";
import type { Area } from "./lib/types";
import { TodaySkeleton } from "./components/Skeleton";
import { TodayTools } from "./components/TodayTools";
import { TalkProvider, useTalk } from "./components/Talk";
import { Tip } from "./components/Tip";
import { DemoBar } from "./components/DemoBar";
import { Onboarding } from "./screens/Onboarding";

// Money has no phone tab: on a phone it opens from the card on Today.
type Tab = "today" | Area;

const TABS: { id: Tab; label: string; icon: keyof typeof Icon }[] = [
  { id: "today", label: "Today", icon: "today" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "commitments", label: "Commitments", icon: "list" },
  { id: "growth", label: "Growth", icon: "growth" },
  { id: "people", label: "People", icon: "people" },
  { id: "money", label: "Finance", icon: "money" },
];

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (!session) return <SignIn />;
  return (
    <ToastProvider>
      <Home />
    </ToastProvider>
  );
}

/** The day's data, the conversation around it, and first setup when there's no day yet. */
function Home() {
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    loadToday().then((d) => {
      setData(d);
      setError("");
    }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    reload();
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);
  return (
    <TalkProvider claudeUrl={data?.profile.checkin_url} onChanged={reload}>
      {DEMO && <DemoBar />}
      {data && !data.profile.onboarded_at
        ? <Onboarding profile={data.profile} onDone={reload} />
        : (data || error || !SETUP) && <Shell data={data} error={error} reload={reload} />}
    </TalkProvider>
  );
}

function Shell({ data, error, reload }: { data: TodayData | null; error: string; reload: () => void }) {
  const { here, talk } = useTalk();
  const toast = useToast();
  const online = useOnline();
  const wide = useWide();
  const [tab, setTabState] = useState<Tab>("today");
  const [detail, setDetail] = useState<string | null>(null); // open commitment
  const [person, setPerson] = useState<string | null>(null); // open person (People)
  const [settings, setSettings] = useState(false);
  const setTab = (t: Tab) => {
    setDetail(null);
    setPerson(null);
    setSettings(false);
    setTabState(t);
    window.scrollTo(0, 0);
  };
  const openCommitment = (id: string) => {
    setSettings(false);
    setTabState("commitments");
    setDetail(id);
    window.scrollTo(0, 0);
  };
  // From Today's People card: their page, with the back button returning to People.
  const openPerson = (id: string) => {
    setSettings(false);
    setDetail(null);
    setTabState("people");
    setPerson(id);
    window.scrollTo(0, 0);
  };
  // Counted on their own server, so the overnight routine can learn what they use and what they don't.
  const ready = !!data;
  useEffect(() => { if (ready) saw(tab); }, [ready, tab]);
  const [capturing, setCapturing] = useState(false);
  const fabAway = useFabAway();
  const holdTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  // A push opens /?card=commitment:<id>; that card is scrolled to and highlighted.
  const [highlight, setHighlight] = useState<string | null>(() => new URLSearchParams(location.search).get("card"));

  const tabs = TABS.filter((t) => t.id === "today" || !data || data.profile.areas.includes(t.id));

  // Live updates while they talk to Claude.
  useEffect(() => {
    const channel = supabase.channel("momo-os-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events_log" }, (payload) => {
        reload();
        if ((payload.new as { source?: string }).source === "agent") toast("Updated from your check-in");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "inbox" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "drafts" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "people" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "threads" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "interactions" }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "resources" }, () => reload())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "finance_snapshots" }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [reload, toast]);

  // Messages from the service worker when a notification is tapped while open.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "open-card") {
        reload();
        // A family push opens the person's page; everything else highlights its card on Today.
        if (String(e.data.card ?? "").startsWith("person:")) return openPerson(e.data.card.slice(7));
        setTab("today");
        setHighlight(e.data.card);
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [reload]);

  // Opened cold from a family push: straight to the person.
  useEffect(() => {
    if (!highlight?.startsWith("person:")) return;
    openPerson(highlight.slice(7));
    setHighlight(null);
    history.replaceState(null, "", location.pathname);
  }, [highlight]);

  useEffect(() => {
    if (!highlight) return;
    const t = window.setTimeout(() => setHighlight(null), 2500);
    if (location.search) history.replaceState(null, "", location.pathname);
    return () => window.clearTimeout(t);
  }, [highlight]);

  // Day and dusk: the evening look from two hours before the check-in until 4 am,
  // the same window in which Today turns into the check-in.
  useEffect(() => {
    if (!data) return;
    const apply = () => {
      const hour = localHour(data.profile.timezone);
      const forced = DEMO ? new URLSearchParams(location.search).get("theme") : null; // demo: ?theme=light|dark
      const evening = forced ? forced === "dark" : hour >= Number(data.profile.checkin_time.slice(0, 2)) - 2 || hour < 4;
      document.documentElement.dataset.theme = evening ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", evening ? "#2f3a47" : "#f7f1e8");
    };
    apply();
    const t = window.setInterval(apply, 60_000);
    return () => window.clearInterval(t);
  }, [data]);

  // The check-in push opens /?open=claude: go straight to the conversation.
  const handoff = useRef(new URLSearchParams(location.search).get("open") === "claude");
  useEffect(() => {
    if (!handoff.current || !data) return;
    handoff.current = false;
    history.replaceState(null, "", location.pathname);
    talk();
  }, [data, talk]);

  const tz = data?.profile.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Desktop: N starts a note (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el.closest("input, textarea, select, [contenteditable]") || capturing) return;
      e.preventDefault();
      setCapturing(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [capturing]);

  const title = settings ? "Settings" : { today: "Today", calendar: "Calendar", commitments: "Commitments", growth: "Growth", people: "People", money: "Finance" }[tab];

  return (
    <div className={`app${wide ? " desk" : ""}`}>
      {wide && (
        <aside className="sidebar">
          <div className="brand">
            <Logo height={26} />
          </div>
          <nav className="side-nav">
            {tabs.map((t) => (
              <button key={t.id} className="side-link" aria-current={!settings && tab === t.id ? "page" : undefined}
                onClick={() => setTab(t.id)}>
                {Icon[t.icon]}{t.label}
              </button>
            ))}
          </nav>
          <button className="btn primary block" onClick={() => setCapturing(true)}>
            New note <kbd>N</kbd>
          </button>
          <button className="btn block" style={{ marginTop: 8 }} onClick={() => talk()}>
            {Icon.chat}{here ? "Talk to Momo" : "Talk to Claude"}
          </button>
          <div style={{ flex: 1 }} />
          <button className="side-link" aria-current={settings ? "page" : undefined}
            onClick={() => { setSettings(true); window.scrollTo(0, 0); }}>
            {Icon.gear}Settings
          </button>
          <div className="side-user">
            <span className="avatar">{(data?.profile.name || "M").slice(0, 1)}</span>
            <span className="small">{data?.profile.name || "You"}</span>
          </div>
        </aside>
      )}
      <main className="screen">
        <div className="header">
          {wide
            ? <h1>{title}{!settings && tab === "today" && <span className="h-sub">{headerDate(tz)}</span>}</h1>
            : <h1>{settings ? "" : { today: headerDate(tz), calendar: "Calendar", commitments: "Commitments", growth: "Growth", people: "People", money: "Finance" }[tab]}</h1>}
          {data && !settings && tab === "today" && <TodayTools data={data} reload={reload} />}
          {!wide && (
            <button className="avatar" aria-label="Settings" onClick={() => { setSettings(true); window.scrollTo(0, 0); }}>
              {(data?.profile.name || "M").slice(0, 1)}
            </button>
          )}
        </div>
        {!online && <div className="banner">Offline · your taps will sync when you're back</div>}
        {error && <div className="banner">Couldn't load: {error}</div>}
        {data && settings && (
          <Settings profile={data.profile} places={data.places} goals={data.goals} onBack={() => setSettings(false)}
            onSaved={reload} />
        )}
        {data && !settings && <Tip key={tab} screen={tab} profile={data.profile} onSeen={reload} />}
        {!data && !error && tab === "today" && !settings && <TodaySkeleton />}
        {data && !settings && tab === "today" && (
          <>
            {/* Push setup is a phone concern; the desktop sidebar has no install step. */}
            {!wide && !DEMO && <SetupCard onOpenSettings={() => setSettings(true)} />}
            <Today data={data} reload={reload} highlight={highlight} onOpenCommitment={openCommitment}
              onOpenCalendar={() => setTab("calendar")} onOpenMoney={() => setTab("money")} onOpenPerson={openPerson}
              wide={wide} />
          </>
        )}
        {data && !settings && tab === "calendar" && <Calendar data={data} reload={reload} />}
        {data && !settings && tab === "money" && (
          <Money data={data} reload={reload} wide={wide} onBack={wide ? undefined : () => setTab("today")} />
        )}
        {data && !settings && tab === "people" && !person && (
          <People data={data} reload={reload} wide={wide} onOpenPerson={(id) => { setPerson(id); window.scrollTo(0, 0); }} />
        )}
        {data && !settings && tab === "people" && person && (
          <PersonDetail id={person} data={data} reload={reload} onBack={() => setPerson(null)} />
        )}
        {data && !settings && tab === "growth" && <Growth data={data} reload={reload} wide={wide} />}
        {data && !settings && tab === "commitments" && wide && (() => {
          // Open on the most recent pick, else the first active commitment.
          const shownCommitment = detail ?? data.commitments.find((c) => c.active)?.id ?? null;
          return (
          // Desktop: list and detail side by side.
          <div className="split">
            <div className="split-list">
              <Commitments data={data} reload={reload} onOpen={openCommitment} selected={shownCommitment} />
            </div>
            <div className="split-detail">
              {shownCommitment
                ? <CommitmentDetail id={shownCommitment} data={data} reload={reload} />
                : <div className="empty">Pick a commitment to see its rhythm, last 8 weeks and skip reasons.</div>}
            </div>
          </div>
          );
        })()}
        {data && !settings && tab === "commitments" && !wide && !detail && (
          <Commitments data={data} reload={reload} onOpen={openCommitment} />
        )}
        {data && !settings && tab === "commitments" && !wide && detail && (
          <CommitmentDetail id={detail} data={data} reload={reload} onBack={() => setDetail(null)} />
        )}
      </main>
      {!wide && !detail && !person && !settings && (
        // Tap: talk to Claude now (voice or text), it acts right away. Press and hold: a note for tonight.
        <button
          className={`fab${fabAway ? " away" : ""}`}
          aria-label={here ? "Talk to Momo" : "Talk to Claude"}
          onPointerDown={() => {
            held.current = false;
            holdTimer.current = window.setTimeout(() => {
              held.current = true;
              setCapturing(true);
            }, 500);
          }}
          onPointerUp={() => window.clearTimeout(holdTimer.current)}
          onPointerLeave={() => window.clearTimeout(holdTimer.current)}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (!held.current) talk();
          }}
        >
          {Icon.plus}
        </button>
      )}
      {capturing && <CaptureSheet onClose={() => setCapturing(false)} onSaved={reload} />}
      {!wide && <nav className="tabbar">
        <div className="tabbar-inner" role="tablist">
          {tabs.filter((t) => t.id !== "money").map((t) => (
            <button key={t.id} className="tab" role="tab" aria-selected={tab === t.id || (t.id === "today" && tab === "money")}
              onClick={() => setTab(t.id)}>
              {Icon[t.icon]}{t.label}
            </button>
          ))}
        </div>
      </nav>}
    </div>
  );
}

/** The floating + steps aside while scrolling down (so it never sits on a row they are reading)
 *  and comes back when they scroll up, are near the top, or reach the end. */
function useFabAway(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 24;
      if (y < 80 || atEnd || y < last - 6) setAway(false);
      else if (y > last + 6) setAway(true);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return away;
}
