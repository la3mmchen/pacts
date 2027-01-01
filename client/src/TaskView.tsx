import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { mailLink, taskMessage } from './copy.ts';
import { About } from './About.tsx';
import { Link } from 'react-router';
import { useHousehold } from './household.tsx';
import type { Choice, Contract, Task } from './types.ts';
import { t } from './i18n/index.ts';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text); // missing without HTTPS, except on this machine
      setSaid(t.task.copied);
    } catch {
      setSaid(t.task.copyByHand);
    }
  };
  return <button className="link" onClick={copy} aria-live="polite">{said || label}</button>;
}

function Letter({ contract }: { contract: Contract }) {
  const [text, setText] = useState('');
  useEffect(() => {
    api<{ text: string }>('GET', `/contracts/${contract.id}/letter`).then((r) => setText(r.text), (e: Error) => setText(e.message));
  }, [contract.id]);
  const email = contract.contact.email && text && mailLink(contract.contact.email, text.split('\n').find((line) => line.startsWith('Kündigung:')) ?? 'Kündigung', text);
  return (
    <>
      <textarea className="letter" aria-label={t.task.letter} value={text} onChange={(e) => setText(e.target.value)} rows={12} />
      <CopyButton text={text} label={t.task.copyLetter} />
      {email && <a className="link" href={email}>{t.task.asEmail}</a>}
    </>
  );
}

/** One question and its answers. `bare`: on the contract's own page, which shows the rest itself. */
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

  return (
    <>
      <div className="say" aria-live="polite">
        <h1 className="huge">{title}</h1>
        <p>{text}</p>
        {!bare && <><About contract={contract} withCost /><Link className="link" to={`/contracts/${contract.id}`}>{t.seeContract}</Link></>}
      </div>
      {task.type === 'send' && <Letter contract={contract} />}
      <div className="answers">
        {task.type === 'decide' && <>{button('keep', t.task.keep)}{button('cancel', t.cancelIt)}</>}
        {task.type === 'send' && <>{button('sent', t.task.sent)}{button('undo', t.task.keepAfterAll, 'link')}</>}
        {task.type === 'rate' && button('keep', t.task.gotIt)}
        {task.type !== 'send' && task.canSnooze && button('later', t.task.later, 'link')}
      </div>
    </>
  );
}
