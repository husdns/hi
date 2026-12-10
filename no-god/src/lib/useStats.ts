import { useCallback, useEffect, useState } from "react";
import { api, type PublicStats } from "./api";

/** Live subscriber/sent counters straight from D1 (no fake numbers). Refreshes every 30 s while visible. */
export function useStats() {
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try { setStats(await api<PublicStats>("/api/stats")); setFailed(false); }
    catch { setFailed(true); }
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(() => { if (!document.hidden) refresh(); }, 30_000);
    const onVis = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [refresh]);

  return { stats, failed, refresh };
}
