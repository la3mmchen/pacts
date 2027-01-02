import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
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

/** The blue half says what this is, and the white one has the form. The line is the one of the timeline: quiet, until one date needs you. */
function Door({ title, text, welcome, children }: { title: string; text: string; welcome?: boolean; children: ReactNode }) {
  return (
    <main className="door">
      <div className="door-front">
        <div className="say"><h1 className={welcome ? 'huge' : undefined}>{title}</h1><p>{text}</p></div>
        <div className="door-line" aria-hidden="true"><i /><i /><i className="now" /><i /></div>
        {welcome && <Quote />}
      </div>
      <div className="door-form">{children}<LanguageButton /></div>
    </main>
  );
}

export function SignIn({ setup, codeNeeded, onDone }: { setup: boolean; codeNeeded: boolean; onDone: () => void }) {
  return (
    <Door title={setup ? t.login.welcome : 'Pacts'} text={setup ? t.login.welcomeText : t.login.text} welcome={!setup}>
      {setup ? <Form path="/auth/setup" withName withCode={codeNeeded} isNew button={t.login.start} onDone={onDone} /> : <Form path="/auth/login" button={t.login.signIn} onDone={onDone} />}
    </Door>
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
  if (!name) return <Door title="Pacts" text={t.login.text}><p role="status" className="muted">{problem || t.moment}</p></Door>;
  return (
    <Door title={t.now.hello(name)} text={t.login.joinText}>
      <Form path={`/auth/invite/${token}`} isNew button={t.login.join} onDone={() => { onDone(); navigate('/', { replace: true }); }} />
    </Door>
  );
}
