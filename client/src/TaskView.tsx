import { type ReactNode, useEffect, useState } from 'react';
import { api } from './api.ts';
import { mailLink, taskMessage } from './copy.ts';
import { About } from './About.tsx';
import { Link } from 'react-router';
import { useHousehold } from './household.tsx';
import type { Choice, Contract, Task } from './types.ts';
import { t } from './i18n/index.ts';

/** With an `icon`, the label is only read out. */
export function CopyButton({ text, label, icon }: { text: string; label: string; icon?: ReactNode }) {
  const [said, setSaid] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text); // missing without HTTPS, except on this machine
      setSaid(t.task.copied);
    } catch {
      setSaid(t.task.copyByHand);
    }
  };
  return <button type="button" className={icon ? 'link copy' : 'link'} onClick={copy} aria-live="polite" aria-label={icon && !said ? label : undefined} title={icon ? label : undefined}>{said || icon || label}</button>;
}

/** A letter to the company, to change, copy or send. `subject`: how the line with the subject begins. */
export function Letter({ contract, path = 'letter', subject = 'Kündigung' }: { contract: Contract; path?: string; subject?: string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    api<{ text: string }>('GET', `/contracts/${contract.id}/${path}`).then((r) => setText(r.text), (e: Error) => setText(e.message));
  }, [contract.id, path]);
  const email = contract.contact.email && text && mailLink(contract.contact.email, text.split('\n').find((line) => line.startsWith(`${subject}:`)) ?? subject, text);
  return (
    <>
      <textarea className="letter" aria-label={t.task.letter} value={text} onChange={(e) => setText(e.target.value)} rows={12} />
      <CopyButton text={text} label={t.task.copyLetter} />
      {email && <a className="link" href={email}>{t.task.asEmail}</a>}
    </>
  );
}

/** One question and its answers. `bare`: in a box on the contract's own page, which shows the rest itself. */
export function TaskView({ task, contract, bare, onDone }: { task: Task; contract: Contract; bare?: boolean; onDone: (choice: Choice | 'undo') => void }) {
  const { today, change } = useHousehold();
  const [busy, setBusy] = useState(false);
  const { title, text } = taskMessage(task, contract, today);
  const run = async (choice: Choice | 'undo') => {
    setBusy(true);
    const ok = choice === 'undo'
      ? await change('DELETE', `/contracts/${contract.id}/decisions/latest`)
      : await change('POST', `/contracts/${contract.id}/decisions`, { choice });
    setBusy(false);
    if (ok) onDone(choice);
  };
  const button = (choice: Choice | 'undo', label: string, className = 'solid') => <button className={className} disabled={busy} onClick={() => run(choice)}>{label}</button>;

  const answers = (
    <>
      {task.type === 'send' && <Letter contract={contract} />}
      <div className="answers">
        {task.type === 'decide' && <>{button('keep', t.task.keep)}{button('cancel', t.cancelIt)}</>}
        {task.type === 'send' && <>{button('sent', t.task.sent)}{button('undo', t.task.keepAfterAll, 'link')}</>}
        {task.type === 'rate' && button('keep', t.task.gotIt)}
        {task.type !== 'send' && task.canSnooze && button('later', t.task.later, 'link')}
      </div>
    </>
  );
  if (bare) return <section className="card asks"><div aria-live="polite"><h2>{title}</h2><p>{text}</p></div>{answers}</section>;
  return (
    <>
      <div className="say" aria-live="polite">
        <h1 className="huge">{title}</h1>
        <p>{text}</p>
        <About contract={contract} withCost /><Link className="link" to={`/contracts/${contract.id}`}>{t.seeContract}</Link>
      </div>
      {answers}
    </>
  );
}
