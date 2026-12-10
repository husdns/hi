export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown; admin?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  if (init.admin) headers.set("X-NoGod-Admin", "1");
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `HTTP ${res.status}`);
  return data as T;
}

export type PublicStats = {
  subscribers: number; paused: number; totalSent: number; enabled: boolean;
  lastRunAt: number | null; intervalMinutes: number; serverTime: number;
};

export type PublicConfig = {
  vapidPublicKey: string | null;
  preview: { title: string; body: string; icon: string; image: string };
  enabled: boolean;
  intervalMinutes: number;
};
