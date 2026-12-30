import { M } from "./Logo";

/** Momo, the one who notices and says it: the M of the logo in a small disc. */
export function MomoMark({ size = 32 }: { size?: number }) {
  return (
    <span className="momo-mark" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 480 465" width={size * 0.5}><path fill="currentColor" fillRule="evenodd" d={M} /></svg>
    </span>
  );
}
