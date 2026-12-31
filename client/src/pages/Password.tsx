import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Field } from '../Fields.tsx';
import { t } from '../i18n/index.ts';

export function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 10) return setProblem(t.login.short);
    setProblem('');
    await api('POST', '/password', { current, next }).then(() => setDone(true), (error: Error) => setProblem(error.message));
  };
  if (done) return <main className="page"><div className="say"><h1>{t.login.doneTitle}</h1><p>{t.login.changed}</p><Link className="link" to="/household">{t.login.backToHousehold}</Link></div></main>;
  return (
    <main className="page">
      <Link className="link" to="/household">{t.nav.household}</Link>
      <h1>{t.login.change}</h1>
      <form className="form" onSubmit={submit}>
        <Field label={t.login.current} type="password" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
        <Field label={t.login.new} type="password" value={next} onChange={setNext} autoComplete="new-password" hint={t.login.tenChars} />
        {problem && <p role="alert" className="problem">{problem}</p>}
        <div className="answers"><button className="solid">{t.save}</button></div>
      </form>
    </main>
  );
}
