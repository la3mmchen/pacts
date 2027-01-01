import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { Field } from '../Fields.tsx';
import { LanguageButton } from '../LanguageButton.tsx';
import { t } from '../i18n/index.ts';
import { Quote } from '../Quote.tsx';

function Form({ path, withName, withCode, isNew, button, onDone }: { path: string; withName?: boolean; withCode?: boolean; isNew?: boolean; button: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isNew && password.length < 10) return setProblem(t.login.shortPassword);
    if (isNew && !/^[a-z0-9._@-]{2,60}$/i.test(username.trim())) return setProblem(t.login.badUsername);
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
      {withName && <Field label={t.login.firstName} value={name} onChange={setName} autoComplete="given-name" autoFocus />}
      <Field label={t.login.username} value={username} onChange={setUsername} autoComplete="username" autoFocus={!withName} />
      <Field label={t.login.password} type="password" value={password} onChange={setPassword} autoComplete={isNew ? 'new-password' : 'current-password'} hint={isNew ? t.login.tenChars : undefined} />
      {withCode && <Field label={t.login.code} value={code} onChange={setCode} autoComplete="off" hint={t.login.codeHint} />}
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="answers"><button className="solid" disabled={busy}>{button}</button></div>
    </form>
  );
}

export function SignIn({ setup, codeNeeded, onDone }: { setup: boolean; codeNeeded: boolean; onDone: () => void }) {
  return (
    <main className="page narrow">
      <div className="say"><h1>{setup ? t.login.welcome : 'Pacts'}</h1><p className="muted">{setup ? t.login.welcomeText : t.login.text}</p></div>
      {!setup && <Quote />}
      {setup ? <Form path="/auth/setup" withName withCode={codeNeeded} isNew button={t.login.start} onDone={onDone} /> : <Form path="/auth/login" button={t.login.signIn} onDone={onDone} />}
      <LanguageButton />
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
  if (!name) return <main className="page narrow"><p role="status" className="muted">{problem || t.moment}</p></main>;
  return (
    <main className="page narrow">
      <div className="say"><h1>{t.now.hello(name)}</h1><p className="muted">{t.login.joinText}</p></div>
      <Form path={`/auth/invite/${token}`} isNew button={t.login.join} onDone={() => { onDone(); navigate('/', { replace: true }); }} />
      <LanguageButton />
    </main>
  );
}
