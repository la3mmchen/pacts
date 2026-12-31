import '@fontsource-variable/schibsted-grotesk';
import './styles.css';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { api } from './api.ts';
import { HouseholdProvider } from './household.tsx';
import { Layout } from './Layout.tsx';
import { Add } from './pages/Add.tsx';
import { Ahead } from './pages/Ahead.tsx';
import { All } from './pages/All.tsx';
import { ContractPage } from './pages/Contract.tsx';
import { Edit } from './pages/Edit.tsx';
import { HouseholdPage } from './pages/Household.tsx';
import { Now } from './pages/Now.tsx';
import { Tired } from './pages/Tired.tsx';
import { Password } from './pages/Password.tsx';
import { InvitePage, SignIn } from './pages/SignIn.tsx';

type Status = { setupNeeded: boolean; setupCodeNeeded: boolean; signedIn: boolean };

function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const check = useCallback(() => {
    api<Status>('GET', '/auth/status').then(setStatus).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(check, [check]);

  if (!status) return <main className="page"><p className="muted" role="status">{error || 'One moment…'}</p></main>;
  return (
    <Routes>
      <Route path="/invite/:token" element={<InvitePage onDone={check} />} />
      {!status.signedIn ? (
        <Route path="*" element={<SignIn setup={status.setupNeeded} codeNeeded={status.setupCodeNeeded} onDone={check} />} />
      ) : (
        <Route element={<HouseholdProvider onSignedOut={check}><Layout /></HouseholdProvider>}>
          <Route path="/" element={<Now />} />
          <Route path="/ahead" element={<Ahead />} />
          <Route path="/contracts" element={<All />} />
          <Route path="/contracts/:id" element={<ContractPage />} />
          <Route path="/contracts/:id/edit" element={<Edit />} />
          <Route path="/tired" element={<Tired />} />
          <Route path="/password" element={<Password />} />
          <Route path="/household" element={<HouseholdPage />} />
          <Route path="/add" element={<Add />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
