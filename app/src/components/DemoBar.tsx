import { SETUP } from "../demo/view";

const REPO = "https://github.com/Maghzaouicreator/momo-os";

/** The demo's one line of context: whose day this is, and where the code lives. */
export function DemoBar() {
  return (
    <div className="demo-bar">
      <span>{SETUP ? "Demo: a new person" : "Demo: Maya is made up"}</span>
      <a href={`${import.meta.env.BASE_URL}${SETUP ? "" : "?setup"}`}>{SETUP ? "See Maya's day" : "See setup"}</a>
      <a href={REPO} target="_blank" rel="noopener">Code</a>
    </div>
  );
}
