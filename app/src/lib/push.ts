// Web push on this device. iPhone only allows it once the app is on the Home
// Screen (opened from there, not Safari), and only after a tap.

import { check, supabase } from "./supabase";

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export async function pushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

function keyBytes(base64url: string): Uint8Array {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Must be called from a tap. Asks permission, subscribes and saves the device. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(import.meta.env.VITE_VAPID_PUBLIC_KEY as string) as BufferSource,
    }));
  const json = sub.toJSON();
  check(
    await supabase.from("push_subscriptions").upsert({
      endpoint: json.endpoint,
      p256dh: json.keys!.p256dh,
      auth: json.keys!.auth,
      user_agent: navigator.userAgent.slice(0, 200),
    }, { onConflict: "endpoint" }),
  );
  return "on";
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

export async function sendTestPush(): Promise<{ delivered: number; failed: number }> {
  const { data, error } = await supabase.functions.invoke("notify", { body: { test: true } });
  if (error) throw new Error("Couldn't send the test push");
  return data;
}

export async function lastPush(): Promise<{ kind: string; sent_at: string; delivered: number } | null> {
  const rows = check(
    await supabase.from("notifications").select("kind, sent_at, delivered").gt("delivered", 0)
      .order("sent_at", { ascending: false }).limit(1),
  ) as { kind: string; sent_at: string; delivered: number }[];
  return rows[0] ?? null;
}
