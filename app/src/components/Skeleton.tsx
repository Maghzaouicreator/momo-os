// Quiet placeholder shapes while Today loads (shadcn/ui Skeleton's idea, MIT),
// so the screen never sits blank or looks broken on a slow connection.

export function TodaySkeleton() {
  const row = (w: string) => (
    <div className="sk-row"><span className="sk sk-dot" /><span className="sk-lines"><span className="sk" style={{ width: w }} /><span className="sk sk-thin" style={{ width: "34%" }} /></span></div>
  );
  return (
    <div aria-busy="true" aria-label="Loading your day">
      <div className="sk sk-card" />
      <div className="sk sk-label" />
      <div className="item-list sk-list">{row("62%")}{row("48%")}{row("70%")}{row("40%")}</div>
      <div className="sk sk-label" />
      <div className="item-list sk-list">{row("55%")}{row("44%")}</div>
    </div>
  );
}
