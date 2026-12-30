// First run: four short steps, and the last one shows what Momo is for.
// 1. Who they are and when their day starts and ends
// 2. The parts of the app they want (the rest stay hidden)
// 3. Something they want to learn, turned into a skill map
// 4. Their first note, sorted while they watch
//
// Nothing is saved until a step needs it, so going back is always safe.

import { useState, type ReactNode } from "react";
import { TurnView, useConversation, useTalk } from "../components/Talk";
import { Logo } from "../components/Logo";
import { Icon } from "../components/ui";
import { draftMap, FIRST_NOTES, SAMPLE, type MapDraft } from "../lib/chat";
import { finishOnboarding, saveNote, saveSkillMap } from "../lib/data";
import { friendlyError } from "../lib/errors";
import { STARTERS } from "../lib/starters";
import { AREAS, type Area, type Profile } from "../lib/types";

const LEVELS = ["New to it", "Know the basics", "Fairly comfortable"];

export function Onboarding({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState(profile.name);
  const [wake, setWake] = useState(profile.wake_time.slice(0, 5));
  const [checkin, setCheckin] = useState(profile.checkin_time.slice(0, 5));
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [areas, setAreas] = useState<Area[]>(profile.areas.filter((a) => a !== "money")); // Finance needs an import first
  const [mapSaved, setMapSaved] = useState(false);

  const steps = ["you", "areas", ...(areas.includes("growth") ? ["learn"] : []), "note"];
  const go = (n: number) => { setError(""); setStep(n); window.scrollTo(0, 0); };
  const next = () => go(step + 1);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(friendlyError(e, "Something didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  }
  const finish = () => run(async () => {
    await finishOnboarding({ name, timezone, wake_time: wake, checkin_time: checkin, areas });
    onDone();
  });

  return (
    <div className="app setup">
      <main className="screen setup-main">
        <div className="setup-top">
          <Logo height={26} />
          <div className="setup-steps" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}
            aria-label={`Step ${step + 1} of ${steps.length}`}>
            {steps.map((s, i) => <i key={s} className={i <= step ? "on" : ""} />)}
          </div>
        </div>

        <div key={steps[step]} className="setup-step">
          {steps[step] === "you" && (
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) next(); }}>
              <h1>Hello, I'm <span className="serif">Momo.</span></h1>
              <p className="setup-lead">You talk for two minutes a day. I remember, sort and prepare, so you only do the parts that need you.</p>
              <label className="lbl" htmlFor="name">What should I call you?</label>
              <input id="name" className="field" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} required />
              <div className="setup-pair">
                <div>
                  <label className="lbl" htmlFor="wake">My day starts</label>
                  <input id="wake" className="field" type="time" value={wake} onChange={(e) => setWake(e.target.value)} required />
                </div>
                <div>
                  <label className="lbl" htmlFor="checkin">I wind down</label>
                  <input id="checkin" className="field" type="time" value={checkin} onChange={(e) => setCheckin(e.target.value)} required />
                </div>
              </div>
              <p className="small quiet">A short brief waits for you in the morning, and a check-in in the evening. Times are in {timezone.replaceAll("_", " ")}.</p>
              <Foot><button className="btn primary block" disabled={!name.trim()}>Continue</button></Foot>
            </form>
          )}

          {steps[step] === "areas" && (
            <>
              <h1>What would you like <span className="serif">a hand with?</span></h1>
              <p className="setup-lead">Pick what matters now. The rest stays out of sight until you turn it on in Settings.</p>
              <div className="setup-areas">
                {AREAS.map((a) => {
                  const on = areas.includes(a.value);
                  return (
                    <button key={a.value} className="setup-area" aria-pressed={on}
                      onClick={() => setAreas(on ? areas.filter((x) => x !== a.value) : [...areas, a.value])}>
                      <span className="setup-area-icon" aria-hidden>{Icon[a.value === "commitments" ? "list" : a.value]}</span>
                      <span><b>{a.label}</b><small>{a.line}</small></span>
                      <span className="setup-tick" aria-hidden>{on && Icon.check}</span>
                    </button>
                  );
                })}
              </div>
              <Foot onBack={() => go(step - 1)}><button className="btn primary block" onClick={next}>Continue</button></Foot>
            </>
          )}

          {steps[step] === "learn" && (
            <Learn saved={mapSaved} busy={busy} run={run} onBack={() => go(step - 1)} onNext={next}
              onSave={(m) => run(async () => { await saveSkillMap(m.goal, m.topics); setMapSaved(true); next(); })} />
          )}

          {steps[step] === "note" && <FirstNote name={name.trim()} busy={busy} onBack={() => go(step - 1)} onFinish={finish} />}
        </div>
        {error && <div className="banner" role="alert">{error}</div>}
      </main>
    </div>
  );
}

function Foot({ onBack, children }: { onBack?: () => void; children: ReactNode }) {
  return (
    <div className="setup-foot">
      {children}
      {onBack && <button type="button" className="btn text" onClick={onBack}>Back</button>}
    </div>
  );
}

function Learn({ saved, busy, run, onBack, onNext, onSave }: {
  saved: boolean;
  busy: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
  onBack: () => void;
  onNext: () => void;
  onSave: (m: MapDraft) => void;
}) {
  const { here } = useTalk();
  const [learn, setLearn] = useState("");
  const [level, setLevel] = useState(LEVELS[0]);
  const [draft, setDraft] = useState<MapDraft | null>(null);

  if (saved) {
    return (
      <>
        <h1>Your map is <span className="serif">ready.</span></h1>
        <p className="setup-lead">It's waiting in Growth. You can change it any time by telling Momo.</p>
        <Foot onBack={onBack}><button className="btn primary block" onClick={onNext}>Continue</button></Foot>
      </>
    );
  }

  if (draft) {
    const stages = [...new Set(draft.topics.map((t) => t.stage))].sort();
    return (
      <>
        <h1>{draft.goal.replace(/ (\S+)$/, " ")}<span className="serif">{draft.goal.match(/\S+$/)}</span></h1>
        <p className="setup-lead">{draft.topics.length} skills, in the order they build on each other. It fills in from what you actually do.</p>
        {stages.map((s, i) => (
          <section key={s} className="setup-stage">
            <div className="section-label">{i === 0 ? "Start here" : i === stages.length - 1 ? "Where it leads" : "Then"}</div>
            {draft.topics.filter((t) => t.stage === s).map((t) => (
              <div key={t.id} className="setup-topic">
                <div><b>{t.name}</b><small>{t.summary}</small></div>
                <button className="setup-x" aria-label={`Leave out ${t.name}`} disabled={draft.topics.length <= 6}
                  onClick={() => setDraft({
                    ...draft,
                    topics: draft.topics.filter((x) => x.id !== t.id).map((x) => ({ ...x, requires: x.requires.filter((r) => r !== t.id) })),
                  })}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            ))}
          </section>
        ))}
        <Foot onBack={() => setDraft(null)}>
          <button className="btn primary block" disabled={busy} onClick={() => onSave(draft)}>{busy ? "Saving…" : "Looks right"}</button>
        </Foot>
      </>
    );
  }

  return (
    <>
      <h1>What do you want <span className="serif">to learn?</span></h1>
      <p className="setup-lead">
        {here ? "In your own words, with the why. I'll turn it into a map you can follow." : "Pick a map to start from. Once Claude is connected, it can draw one from your own words."}
      </p>
      {here && (
        <>
          <textarea className="field" rows={4} aria-label="What you want to learn" value={learn} maxLength={2000}
            placeholder="I'm a product designer and I want to answer my own data questions, because…"
            onChange={(e) => setLearn(e.target.value)} />
          <span className="lbl">Where are you now?</span>
          <div className="chips">
            {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={l === level} onClick={() => setLevel(l)}>{l}</button>)}
          </div>
          {SAMPLE && <p className="small quiet">In this demo the map is a sample. In your own copy, Claude draws it from what you write.</p>}
        </>
      )}
      <div className="section-label">{here ? "Or start from one of these" : "Start from"}</div>
      <div className="chips">
        {STARTERS.map((s) => <button key={s.id} className="chip" onClick={() => setDraft({ goal: s.goal, topics: s.topics })}>{s.label}</button>)}
      </div>
      <Foot onBack={onBack}>
        {here && (
          <button className="btn primary block" disabled={busy || learn.trim().length < 5}
            onClick={() => run(async () => setDraft(await draftMap(learn.trim(), level)))}>
            {busy ? "Drawing your map…" : "Draw my map"}
          </button>
        )}
        <button className={`btn block${here ? " text" : ""}`} onClick={onNext}>Not now</button>
      </Foot>
    </>
  );
}

function FirstNote({ name, busy, onBack, onFinish }: { name: string; busy: boolean; onBack: () => void; onFinish: () => void }) {
  const { here, recheck } = useTalk();
  const chat = useConversation(() => {});
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const turn = chat.turns[0];
  const settled = (turn && !chat.busy) || saved;

  async function send(note: string) {
    if (here) return chat.send(note);
    setError("");
    try {
      await saveNote(note);
      setSaved(note);
    } catch (e) {
      setError(friendlyError(e, "Couldn't save, try again"));
    }
  }

  return (
    <>
      <h1>{settled ? <>That's all <span className="serif">it takes.</span></> : <>Now, tell me <span className="serif">one thing.</span></>}</h1>
      {!turn && !saved && (
        <>
          <p className="setup-lead">Anything on your mind, {name}. Say it the way you'd text a friend.</p>
          <div className="chat-openers" style={{ margin: "0 0 12px" }}>
            {FIRST_NOTES.map((n) => <button key={n} className="chat-opener" onClick={() => (SAMPLE ? send(n) : setText(n))}>{n}</button>)}
          </div>
          {!SAMPLE && (
            <textarea className="field" rows={3} aria-label="Your first note" value={text} onChange={(e) => setText(e.target.value)} />
          )}
        </>
      )}
      {turn && <div className="setup-chat"><TurnView turn={turn} busy={chat.busy} /></div>}
      {saved && (
        <>
          <div className="setup-chat"><div className="chat-you">{saved}</div></div>
          <p className="setup-lead">Saved. Momo sorts it as soon as Claude is connected, and there are two ways to do that:</p>
          <Connect onCheck={recheck} />
        </>
      )}
      {error && <div className="banner" role="alert">{error}</div>}
      <Foot onBack={turn || saved ? undefined : onBack}>
        {settled
          ? <button className="btn primary block" disabled={busy} onClick={onFinish}>{busy ? "One moment…" : "Open Today"}</button>
          : !turn && !SAMPLE && <button className="btn primary block" disabled={!text.trim()} onClick={() => send(text.trim())}>{here ? "Sort it" : "Save it"}</button>}
        {!settled && !turn && <button className="btn text block" onClick={onFinish}>Skip</button>}
      </Foot>
    </>
  );
}

/** The two ways to connect Claude. Also in Settings. */
export function Connect({ onCheck }: { onCheck: () => Promise<{ ready: boolean; reason?: string }> }) {
  const [reason, setReason] = useState("");
  const [checking, setChecking] = useState(false);
  return (
    <div className="connect">
      <div className="card">
        <div className="card-title"><span>With your Claude subscription</span></div>
        <p className="card-line">You talk in the Claude app and everything shows up here. Run <code>npm run connector</code> on your computer: it prints an address to add in Claude under Settings, Connectors.</p>
      </div>
      <div className="card">
        <div className="card-title"><span>With an API key</span></div>
        <p className="card-line">You talk right here in the app and pay per use. Run <code>npm run claude-key</code>: the key goes to your own server and never to this phone.</p>
        <div className="card-actions">
          <button className="btn" disabled={checking} onClick={async () => {
            setChecking(true);
            const s = await onCheck();
            setReason(s.ready ? "Connected." : `${s.reason ?? "Not connected yet"}.`);
            setChecking(false);
          }}>{checking ? "Checking…" : "Check the key"}</button>
        </div>
        {reason && <p className="card-line" role="status">{reason}</p>}
      </div>
    </div>
  );
}
