import '@fontsource-variable/schibsted-grotesk';
import './styles.css';
import { StrictMode, useCallback, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { api } from './api.ts';
import { HouseholdProvider } from './household.tsx';
import { language, startLanguage, watchLanguage } from './i18n/index.ts';
import { Layout } from './Layout.tsx';
import { Add } from './pages/Add.tsx';
import { Ahead } from './pages/Ahead.tsx';
import { DocumentsPage } from './pages/Documents.tsx';
import { Ask } from './pages/Ask.tsx';
import { All } from './pages/All.tsx';
import { ContractPage } from './pages/Contract.tsx';
import { Changes } from './pages/Changes.tsx';
import { Edit } from './pages/Edit.tsx';
import { HouseholdPage } from './pages/Household.tsx';
import { Now } from './pages/Now.tsx';
import { Tired } from './pages/Tired.tsx';
import { Overview } from './pages/Overview.tsx';
import { Types } from './pages/Types.tsx';
import { Password } from './pages/Password.tsx';
import { InvitePage, SignIn } from './pages/SignIn.tsx';

const SIGNED_IN = { setupNeeded: false, setupCodeNeeded: false, signedIn: true };

function App() {
  // Most visits are signed in, so the household loads right away. Only if that is refused, the server is asked why.
  const [status, setStatus] = useState(SIGNED_IN);
  const enter = () => setStatus(SIGNED_IN);
  const check = useCallback(() => api<typeof SIGNED_IN>('GET', '/auth/status').then(setStatus), []);
  return (
    <Routes>
      <Route path="/invite/:token" element={<InvitePage onDone={enter} />} />
      {!status.signedIn ? (
        <Route path="*" element={<SignIn setup={status.setupNeeded} codeNeeded={status.setupCodeNeeded} onDone={enter} />} />
      ) : (
        <Route element={<HouseholdProvider onSignedOut={check}><Layout /></HouseholdProvider>}>
          <Route path="/" element={<Now />} />
          <Route path="/ahead" element={<Ahead />} />
          <Route path="/contracts" element={<All />} />
          <Route path="/contracts/:id" element={<ContractPage />} />
          <Route path="/contracts/:id/edit" element={<Edit />} />
          <Route path="/contracts/:id/documents" element={<DocumentsPage />} />
          <Route path="/ask" element={<Ask />} />
          <Route path="/tired" element={<Tired />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/changes" element={<Changes />} />
          <Route path="/types" element={<Types />} />
          <Route path="/password" element={<Password />} />
          <Route path="/household" element={<HouseholdPage />} />
          <Route path="/add" element={<Add />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}

/** Another language draws everything again, but keeps what someone has typed so far. */
function Root() {
  useSyncExternalStore(watchLanguage, () => language);
  return <App />;
}

startLanguage();
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Root /></BrowserRouter></StrictMode>);
