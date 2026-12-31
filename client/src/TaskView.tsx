import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { facts, mailLink, taskMessage } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Choice, Contract, Task } from './types.ts';

export const DONE: Record<Choice, string> = {
  keep: 'Kept.', later: 'We’ll ask again in a week.', cancel: '', sent: 'Done. We’ll keep it in view until it ends.',
};

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState('');
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Please copy it by hand'));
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
      <textarea className="letter" aria-label="Your letter" value={text} onChange={(e) => setText(e.target.value)} rows={12} />
      <CopyButton text={text} label="Copy the letter" />
      {email && <a className="link" href={email}>Open as email</a>}
    </>
  );
}

/** One question and its answers. */
export function TaskView({ task, contract, onDone }: { task: Task; contract: Contract; onDone: (choice: Choice | 'undo') => void }) {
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
        {task.type !== 'send' && <p className="muted">{facts(contract, members)}</p>}
      </div>
      {task.type === 'send' && <Letter contract={contract} />}
      <div className="answers">
        {task.type === 'decide' && <>{button('keep', 'Keep it')}{button('cancel', 'Cancel it')}</>}
        {task.type === 'send' && <>{button('sent', 'I’ve sent it')}{button('undo', 'Keep it after all', 'link')}</>}
        {task.type === 'rate' && button('keep', 'Got it')}
        {task.type !== 'send' && task.canSnooze && button('later', 'Ask me next week', 'link')}
      </div>
    </>
  );
}
