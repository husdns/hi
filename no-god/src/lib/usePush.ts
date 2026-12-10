import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type PublicConfig } from "./api";

export type PushState =
  | "loading"
  | "unsupported"   // browser has no Web Push
  | "ios-install"   // iOS Safari: Web Push only works after "Add to Home Screen" (iOS 16.4+)
  | "denied"        // user blocked notifications in browser settings
  | "idle"          // not subscribed
  | "active"        // subscribed and receiving
  | "paused";       // subscribed, but paused by the user

function b64uToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function subKeys(sub: PushSubscription) {
  const j = sub.toJSON();
  return { endpoint: sub.endpoint, auth: j.keys?.auth ?? "" };
}

export function usePush(onChange?: () => void) {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const configRef = useRef<Promise<PublicConfig> | null>(null);

  const loadConfig = useCallback(() => {
    configRef.current ??= api<PublicConfig>("/api/config").then((c) => { setConfig(c); return c; });
    return configRef.current;
  }, []);

  const refresh = useCallback(async () => {
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) { setState(isIOS() && !isStandalone() ? "ios-install" : "unsupported"); return; }
    if (Notification.permission === "denied") { setState("denied"); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub || Notification.permission !== "granted") { setState("idle"); return; }
      const st = await api<{ exists: boolean; active: boolean }>("/api/subscription/status", { method: "POST", json: subKeys(sub) });
      setState(st.exists ? (st.active ? "active" : "paused") : "idle");
    } catch {
      setState("idle");
    }
  }, []);

  useEffect(() => {
    loadConfig().catch(() => undefined);
    refresh();
  }, [loadConfig, refresh]);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); onChange?.(); }
    catch (e) { setError(e instanceof ApiError || e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }, [onChange]);

  const enable = useCallback(() => run(async () => {
    // Ask permission only in response to this click.
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "idle");
      throw new Error(permission === "denied" ? "تم رفض الإذن. فعّل الإشعارات من إعدادات المتصفح." : "لم يُمنح الإذن.");
    }
    const cfg = await loadConfig();
    if (!cfg.vapidPublicKey) throw new Error("الخادم غير مهيأ بعد (VAPID).");
    const key = b64uToBytes(cfg.vapidPublicKey);
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Reuse the existing channel (no duplicates). Only re-create it if the server key changed.
    if (sub && !sameKey(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api("/api/subscribe", { method: "POST", json: { subscription: sub.toJSON() } });
    setState("active");
  }), [run, loadConfig]);

  const withSub = useCallback(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) { setState("idle"); throw new Error("لا يوجد اشتراك على هذا الجهاز."); }
    return sub;
  }, []);

  const pause = useCallback(() => run(async () => {
    const sub = await withSub();
    await api("/api/subscription/pause", { method: "POST", json: subKeys(sub) });
    setState("paused");
  }), [run, withSub]);

  const resume = useCallback(() => run(async () => {
    const sub = await withSub();
    try {
      await api("/api/subscription/resume", { method: "POST", json: subKeys(sub) });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) await api("/api/subscribe", { method: "POST", json: { subscription: sub.toJSON() } });
      else throw e;
    }
    setState("active");
  }), [run, withSub]);

  const unsubscribe = useCallback(() => run(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api("/api/subscription/delete", { method: "POST", json: subKeys(sub) });
      await sub.unsubscribe();
    }
    setState("idle");
  }), [run]);

  return { state, busy, error, config, enable, pause, resume, unsubscribe };
}
