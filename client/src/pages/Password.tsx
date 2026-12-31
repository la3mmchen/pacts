import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.ts';
import { Field } from '../Fields.tsx';

export function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 10) return setProblem('Please use at least 10 characters.');
    setProblem('');
    await api('POST', '/password', { current, next }).then(() => setDone(true), (error: Error) => setProblem(error.message));
  };
  if (done) return <main className="page"><div className="say"><h1>Done.</h1><p>Your password is changed. Your other devices need to sign in again.</p><Link className="link" to="/household">Back to Household</Link></div></main>;
  return (
    <main className="page">
      <Link className="link" to="/household">Household</Link>
      <h1>Change password</h1>
      <form className="form" onSubmit={submit}>
        <Field label="Current password" type="password" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
        <Field label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" hint="At least 10 characters" />
        {problem && <p role="alert" className="problem">{problem}</p>}
        <div className="answers"><button className="solid">Save</button></div>
      </form>
    </main>
  );
}
