import { lazy, Suspense } from "react";
import Landing from "./Landing";

const AdminApp = lazy(() => import("./admin/AdminApp"));

export default function App() {
  if (window.location.pathname.replace(/\/+$/, "") === "/admin") {
    return (
      <Suspense fallback={<div className="grid min-h-dvh place-items-center font-mono text-sm text-white/40">loading…</div>}>
        <AdminApp />
      </Suspense>
    );
  }
  return <Landing />;
}
