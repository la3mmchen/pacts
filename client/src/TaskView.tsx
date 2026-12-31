import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { facts, mailLink, taskMessage } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Choice, Contract, Task } from './types.ts';
import { t } from './i18n/index.ts';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState('');
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid(t.task.copied), () => setSaid(t.task.copyByHand));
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

/** One question and its answers. */
/** `bare`: the page already shows company, cost and people. */
export function TaskView({ task, contract, bare, onDone }: { task: Task; contract: Contract; bare?: boolean; onDone: (choice: Choice | 'undo') => void }) {
  const { today, members, change } = useHousehold();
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
        {task.type !== 'send' && !bare && <p className="muted">{facts(contract, members)}</p>}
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
