import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Dashboard } from '../pages/Dashboard';
import { LockScreen } from '../pages/LockScreen';
import { Toaster } from '../ui/kit';
import { Shell } from './Shell';
import { StoreProvider, useStore } from './store';

const VoicePage = lazy(() => import('../pages/VoicePage'));
const OcrPage = lazy(() => import('../pages/OcrPage'));
const StudentPage = lazy(() => import('../pages/StudentPage'));
const ImportPage = lazy(() => import('../pages/ImportPage'));
const StudentsPage = lazy(() => import('../pages/StudentsPage'));
const ReviewPage = lazy(() => import('../pages/ReviewPage'));
const LogPage = lazy(() => import('../pages/LogPage'));
const SettingsPage = lazy(() => import('../pages/SettingsPage'));
const EmisPage = lazy(() => import('../pages/EmisPage'));
const SequentialFillPage = lazy(() => import('../pages/SequentialFillPage'));
const ExportPage = lazy(() => import('../pages/ExportPage'));

function Loading() {
  return <div className="mx-auto mt-24 size-10 animate-spin rounded-full border-2 border-line border-t-gold" role="status" aria-label="جارٍ التحميل" />;
}

function AnimatedRoutes() {
  const loc = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={loc.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}>
        <Suspense fallback={<Loading />}>
          <Routes location={loc}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/voice" element={<VoicePage />} />
            <Route path="/voice/:id" element={<VoicePage />} />
            <Route path="/ocr" element={<OcrPage />} />
            <Route path="/manual" element={<StudentPage />} />
            <Route path="/student/:id" element={<StudentPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/log" element={<LogPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/emis" element={<EmisPage />} />
            <Route path="/emis/fill/:id" element={<SequentialFillPage />} />
            <Route path="/export" element={<ExportPage />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

function Gate() {
  const { ready, locked } = useStore();
  if (!ready) return <Loading />;
  if (locked) return <LockScreen />;
  return (
    <Shell>
      <AnimatedRoutes />
    </Shell>
  );
}

export function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Gate />
        <Toaster />
      </HashRouter>
    </StoreProvider>
  );
}
