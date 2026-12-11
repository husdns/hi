import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { api, type Admin } from './lib/api';
import { MetaProvider } from './lib/store';
import { registerSW, syncSubscription } from './lib/push';
import { ConfirmProvider, Spinner, ToastProvider } from './components/ui';
import Layout, { Logo } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import StudentForm from './pages/StudentForm';
import StudentDetail from './pages/StudentDetail';
import Installments from './pages/Installments';
import Notifications from './pages/Notifications';
import Settings from './pages/Settings';
import Subjects from './pages/Subjects';

interface AuthState { authenticated: boolean; admin: Admin | null; setupRequired: boolean }

function Splash() {
  return <div className="min-h-dvh grid place-items-center"><div className="flex flex-col items-center gap-5"><Logo size={72} /><Spinner /></div></div>;
}

function SWNavigator() {
  const nav = useNavigate();
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'navigate' && typeof e.data.url === 'string') nav(e.data.url); };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, [nav]);
  return null;
}

export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const check = () => api<AuthState>('/api/auth/state').then(setAuth).catch(() => setAuth({ authenticated: false, admin: null, setupRequired: false }));
  useEffect(() => {
    check();
    registerSW();
    const onExpired = () => setAuth((a) => (a ? { ...a, authenticated: false } : a));
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);
  useEffect(() => { if (auth?.authenticated) syncSubscription(); }, [auth?.authenticated]);

  return (
    <ToastProvider>
      <ConfirmProvider>
        {!auth ? <Splash /> : !auth.authenticated ? <Login setup={auth.setupRequired} onDone={check} /> : (
          <BrowserRouter>
            <SWNavigator />
            <MetaProvider fallback={<Splash />}>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Dashboard />} />
                  <Route path="students" element={<Students />} />
                  <Route path="students/new" element={<StudentForm />} />
                  <Route path="students/:id" element={<StudentDetail />} />
                  <Route path="students/:id/edit" element={<StudentForm />} />
                  <Route path="installments" element={<Installments />} />
                  <Route path="notifications" element={<Notifications />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="subjects" element={<Subjects />} />
                  <Route path="*" element={<Dashboard />} />
                </Route>
              </Routes>
            </MetaProvider>
          </BrowserRouter>
        )}
      </ConfirmProvider>
    </ToastProvider>
  );
}
