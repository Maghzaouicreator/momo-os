// Settings: notifications, times, the check-in link, install help.
// Everything else (rules, goals) changes in conversation with Claude.

import { useEffect, useState } from "react";
import { Icon, useToast } from "../components/ui";
import { check, supabase } from "../lib/supabase";
import { useTalk } from "../components/Talk";
import { Connect } from "./Onboarding";
import { AREAS, type Goal, type Place, type Profile } from "../lib/types";
import { areaName } from "../lib/areas";
import { PlacesSettings } from "../components/PlacesSettings";
import { disablePush, enablePush, isStandalone, lastPush, pushState, sendTestPush, type PushState } from "../lib/push";
import { clock } from "../lib/time";
import { friendlyError } from "../lib/errors";
import { dropLearning, learnings, type Learning } from "../lib/data";

const PUSH_COPY: Record<PushState, string> = {
  on: "On for this device",
  off: "Off",
  denied: "Blocked. Turn them on in iPhone Settings → Notifications → Momo OS.",
  "needs-install": "Add Momo OS to your Home Screen first (below), then open it from there.",
  unsupported: "This browser can't receive notifications.",
};

export function Settings(
  { profile, places, goals, onBack, onSaved }: {
    profile: Profile;
    places: Place[];
    goals: Goal[];
    onBack: () => void;
    onSaved: () => void;
  },
) {
  const toast = useToast();
  const { status: claude, recheck } = useTalk();
  const [push, setPush] = useState<PushState | null>(null);
  const [last, setLast] = useState<Awaited<ReturnType<typeof lastPush>>>(null);
  const [lastClaude, setLastClaude] = useState<string | null>(null);
  const [alarmRun, setAlarmRun] = useState<{ ran_at: string; count: number } | null | undefined>(undefined);
  const [wake, setWake] = useState(profile.wake_time.slice(0, 5));
  const [checkin, setCheckin] = useState(profile.checkin_time.slice(0, 5));
  const [cap, setCap] = useState(profile.nudge_cap);
  const [url, setUrl] = useState(profile.checkin_url ?? "");
  const [label, setLabel] = useState(profile.private_label);
  const [busy, setBusy] = useState(false);
  const [learned, setLearned] = useState<Learning[]>([]);
  const tz = profile.timezone;

  async function notTrue(id: string) {
    try {
      await dropLearning(id);
      setLearned((all) => all.filter((l) => l.id !== id));
      toast("Forgotten");
    } catch (e) {
      toast(friendlyError(e, "Couldn't forget it, try again"));
    }
  }

  useEffect(() => {
    pushState().then(setPush);
    learnings().then(setLearned).catch(() => {});
    lastPush().then(setLast).catch(() => {});
    supabase.from("events_log").select("created_at").eq("source", "agent").order("created_at", { ascending: false })
      .limit(1).then(({ data }) => setLastClaude(data?.[0]?.created_at ?? null));
    supabase.from("alarm_runs").select("ran_at, alarms").order("ran_at", { ascending: false }).limit(1)
      .then(({ data }) => setAlarmRun(data?.[0] ? { ran_at: data[0].ran_at, count: data[0].alarms.length } : null));
  }, []);

  async function save(fields: Partial<Profile>, message = "Saved") {
    try {
      check(await supabase.from("profile").update(fields).eq("id", 1));
      onSaved();
      toast(message);
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  async function setGoalPrivate(g: Goal, value: boolean) {
    if (g.private === value) return;
    try {
      check(await supabase.from("goals").update({ private: value }).eq("id", g.id));
      onSaved();
      toast(value ? `${areaName(g)} is private` : `${areaName(g)} shows its titles`);
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  async function turnOn() {
    setBusy(true);
    try {
      const state = await enablePush();
      setPush(state);
      if (state === "on") {
        const r = await sendTestPush();
        toast(r.delivered ? "Notifications on. A test push is on its way." : "Notifications on, but the test push failed");
        lastPush().then(setLast);
      }
    } catch (e) {
      toast(friendlyError(e, "Couldn't turn on notifications"));
    } finally {
      setBusy(false);
    }
  }

  const when = (iso: string) => {
    const d = new Date(iso);
    const sameDay = d.toDateString() === new Date().toDateString();
    return `${sameDay ? "today" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${clock(iso, tz)}`;
  };

  return (
    <>
      <button className="btn text" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back}Back</button>
      <h2 style={{ fontSize: 24, margin: "4px 0 0" }}>Settings</h2>

      <div className="section-label">What you use</div>
      <div className="chips">
        {AREAS.map((a) => {
          const on = profile.areas.includes(a.value);
          return (
            <button key={a.value} className="chip" aria-pressed={on}
              onClick={() => save({ areas: on ? profile.areas.filter((x) => x !== a.value) : [...profile.areas, a.value] },
                on ? `${a.label} is hidden. Nothing was deleted.` : `${a.label} is back`)}>{a.label}</button>
          );
        })}
      </div>

      {learned.length > 0 && (
        <>
          <div className="section-label">What Momo has learned</div>
          <div className="card">
            {learned.map((l) => (
              <div key={l.id} className="learned">
                <div style={{ flex: 1 }}><p>{l.noticed}</p><p className="small quiet">{l.change}</p></div>
                <button className="btn text" onClick={() => notTrue(l.id)}>Not true</button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-label">Claude</div>
      {claude?.ready
        ? <p className="small quiet" style={{ marginTop: 0 }}>Momo answers here in the app, with your own API key{claude.model ? ` (${claude.model})` : ""}.</p>
        : <Connect onCheck={recheck} />}

      <div className="section-label">Notifications</div>
      <div className="card">
        <div>{push ? PUSH_COPY[push] : "Checking…"}</div>
        {last && (
          <div className="card-line">
            Last push delivered: {last.kind === "test" ? "test" : last.kind} · {when(last.sent_at)}
          </div>
        )}
        {(push === "off" || push === "on") && <div className="card-actions">
          {push === "off" && <button className="btn primary" disabled={busy} onClick={turnOn}>Turn on notifications</button>}
          {push === "on" && (
            <>
              <button className="btn" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  const r = await sendTestPush();
                  toast(r.delivered ? "Test push sent" : "The test push didn't arrive. Try turning notifications off and on.");
                  lastPush().then(setLast);
                } catch (e) {
                  toast(friendlyError(e, "Couldn't send"));
                } finally {
                  setBusy(false);
                }
              }}>Send a test push</button>
              <button className="btn text" onClick={async () => { await disablePush(); setPush("off"); }}>Turn off</button>
            </>
          )}
        </div>}
      </div>

      <label className="lbl">Nudges when something is due (besides the brief and check-in)</label>
      <div className="segmented">
        {[{ n: 3, label: "On" }, { n: 0, label: "Off" }].map(({ n, label }) => (
          <button key={n} aria-selected={(cap > 0) === (n > 0)} onClick={() => { setCap(n); save({ nudge_cap: n }); }}>{label}</button>
        ))}
      </div>

      <div className="section-label">Times</div>
      <label className="lbl" htmlFor="wake">Wake-up (morning brief)</label>
      <input id="wake" className="field" type="time" value={wake} onChange={(e) => setWake(e.target.value)}
        onBlur={() => wake !== profile.wake_time.slice(0, 5) && save({ wake_time: wake })} />
      <label className="lbl" htmlFor="checkin">Check-in reminder</label>
      <input id="checkin" className="field" type="time" value={checkin} onChange={(e) => setCheckin(e.target.value)}
        onBlur={() => checkin !== profile.checkin_time.slice(0, 5) && save({ checkin_time: checkin })} />

      <PlacesSettings places={places} profile={profile} onSaved={onSaved} />

      <div className="section-label">Privacy</div>
      <p className="small quiet" style={{ marginTop: 0 }}>
        Private things show as your label on Today, the calendar, notifications and alarms. Tap one to see what it is.
      </p>
      <label className="lbl" htmlFor="private-label">Show private things as</label>
      <input id="private-label" className="field" value={label} maxLength={40}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => label.trim() && label.trim() !== profile.private_label && save({ private_label: label.trim() })} />
      {goals.length > 0 && <label className="lbl">Private life areas</label>}
      {goals.map((g) => (
        <div key={g.id} className="row" style={{ cursor: "default" }}>
          <div className="row-main"><div className="row-title">{areaName(g)}</div></div>
          <div className="segmented" style={{ width: 160 }}>
            <button aria-selected={!g.private} onClick={() => setGoalPrivate(g, false)}>Shown</button>
            <button aria-selected={g.private} onClick={() => setGoalPrivate(g, true)}>Private</button>
          </div>
        </div>
      ))}

      <div className="section-label">Check-in link</div>
      <p className="small quiet" style={{ marginTop: 0 }}>
        Where "Start in Claude" goes. Open your Momo OS project in Claude, copy its address and paste it here.
      </p>
      <input className="field" type="url" placeholder="https://claude.ai/project/…" value={url}
        onChange={(e) => setUrl(e.target.value)}
        onBlur={() => url !== (profile.checkin_url ?? "") && save({ checkin_url: url.trim() || null })} />

      {!isStandalone() && (
        <>
          <div className="section-label">Install on your iPhone</div>
          <ol className="small" style={{ paddingLeft: 20, marginTop: 0 }}>
            <li>Open this page in <b>Safari</b>.</li>
            <li>Tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</li>
            <li>Open Momo OS from the Home Screen and turn on notifications here.</li>
          </ol>
        </>
      )}

      <div className="section-label">Shortcuts</div>
      <p className="small quiet" style={{ marginTop: 0 }}>
        <b>Life note</b> on your Action Button drops notes into the same inbox as the + button.
      </p>
      <p className="small quiet">
        <b>Momo OS alarms</b> sets a phone alarm for each leave-by time every morning.{" "}
        {alarmRun === undefined ? "" : alarmRun
          ? `Last ran ${when(alarmRun.ran_at)} · ${alarmRun.count} ${alarmRun.count === 1 ? "alarm" : "alarms"}.`
          : "Not set up yet."}
      </p>

      <div className="section-label">About</div>
      <p className="small quiet" style={{ marginTop: 0 }}>
        Last change from Claude: {lastClaude ? when(lastClaude) : "none yet"}
      </p>
      <button className="btn block" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  );
}
