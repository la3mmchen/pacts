import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { Field } from '../Fields.tsx';

function Form({ path, withName, withCode, isNew, button, onDone }: { path: string; withName?: boolean; withCode?: boolean; isNew?: boolean; button: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isNew && password.length < 10) return setProblem('Please use at least 10 characters for the password.');
    if (isNew && !/^[a-z0-9._@-]{2,60}$/i.test(username.trim())) return setProblem('Usernames can have letters, numbers and . _ @ -');
    setBusy(true);
    setProblem('');
    try {
      await api('POST', path, { username, password, ...(withName ? { name } : {}), ...(withCode ? { code } : {}) });
      onDone();
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      {withName && <Field label="Your first name" value={name} onChange={setName} autoComplete="given-name" autoFocus />}
      <Field label="Username" value={username} onChange={setUsername} autoComplete="username" autoFocus={!withName} />
      <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete={isNew ? 'new-password' : 'current-password'} hint={isNew ? 'At least 10 characters' : undefined} />
      {withCode && <Field label="Setup code" value={code} onChange={setCode} autoComplete="off" hint="The SETUP_CODE this server was started with" />}
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="answers"><button className="solid" disabled={busy}>{button}</button></div>
    </form>
  );
}

export function SignIn({ setup, codeNeeded, onDone }: { setup: boolean; codeNeeded: boolean; onDone: () => void }) {
  return (
    <main className="page narrow">
      <div className="say"><h1>{setup ? 'Welcome to Pacts.' : 'Pacts'}</h1><p className="muted">{setup ? 'Create the first login. You can invite others later.' : 'All your contracts, and quiet until one needs you.'}</p></div>
      {setup ? <Form path="/auth/setup" withName withCode={codeNeeded} isNew button="Start" onDone={onDone} /> : <Form path="/auth/login" button="Sign in" onDone={onDone} />}
    </main>
  );
}

export function InvitePage({ onDone }: { onDone: () => void }) {
  const token = encodeURIComponent(useParams().token!);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    api<{ name: string }>('GET', `/auth/invite/${token}`).then((r) => setName(r.name), (e: Error) => setProblem(e.message));
  }, [token]);
  if (!name) return <main className="page narrow"><p role="status" className="muted">{problem || 'One moment…'}</p></main>;
  return (
    <main className="page narrow">
      <div className="say"><h1>Hello {name}.</h1><p className="muted">Choose a username and password to join the household.</p></div>
      <Form path={`/auth/invite/${token}`} isNew button="Join" onDone={() => { onDone(); navigate('/', { replace: true }); }} />
    </main>
  );
}
