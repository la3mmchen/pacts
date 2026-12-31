import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { count, euro } from '../copy.ts';
import { Field } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import { CopyButton } from '../TaskView.tsx';
import type { Member } from '../types.ts';

const ACCESS = { login: 'Has a login', invited: 'Invited', none: 'No login needed' };

export function HouseholdPage() {
  const { members } = useHousehold();
  const [adding, setAdding] = useState(false);
  if (adding) return <AddMember onDone={() => setAdding(false)} />;
  return (
    <main className="page">
      <h1>Household</h1>
      <p className="muted">Shared costs are split evenly.</p>
      {([['person', 'People'], ['thing', 'Things']] as const).map(([kind, title]) => {
        const own = members.filter((m) => m.kind === kind);
        return own.length > 0 && <section key={kind}><h2 className="label">{title}</h2>{own.map((m) => <MemberRow key={m.id} member={m} />)}</section>;
      })}
      <div className="answers"><button className="link" onClick={() => setAdding(true)}>Add someone or something</button><a className="link quiet" href="/api/export" download>Download all data</a></div>
    </main>
  );
}

function MemberRow({ member }: { member: Member }) {
  const { contracts, me, change } = useHousehold();
  const [link, setLink] = useState('');
  const [sure, setSure] = useState(false);
  const [newName, setNewName] = useState<string | null>(null); // null: not renaming
  const own = contracts.filter((c) => c.status === 'active' && c.memberIds.includes(member.id));
  const share = own.filter((c) => c.direction === 'expense').reduce((sum, c) => sum + c.monthly / c.memberIds.length, 0);
  const path = `/members/${member.id}`;
  const invite = async () => {
    const made = await change<{ token: string }>('POST', `${path}/invite`);
    if (made) setLink(`${location.origin}/invite/${made.token}`);
  };
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (newName?.trim() && await change('PATCH', path, { name: newName })) setNewName(null);
  };
  return (
    <details className="member">
      <summary className="row"><b>{member.name}</b>{member.kind === 'person' && <span className="muted">{ACCESS[member.access]}</span>}</summary>
      <div className="member-body">
        <p>{own.length ? `${count(own.length, 'contract')}, ${euro(share)} a month` : 'No contracts yet'}</p>
        {own.length > 0 && <Link className="link" to={`/contracts?for=${member.id}`}>Show them</Link>}
        {member.id === me.memberId && <Link className="link" to="/password">Change password</Link>}
        {newName === null ? <button className="link" onClick={() => setNewName(member.name)}>Rename</button> : (
          <form className="form" onSubmit={rename}>
            <Field autoFocus label="New name" value={newName} onChange={setNewName} autoComplete="off" />
            <div className="answers"><button className="solid">Save</button><button type="button" className="link" onClick={() => setNewName(null)}>Cancel</button></div>
          </form>
        )}
        {member.access !== 'login' && <button className="link" onClick={() => change('PATCH', path, { kind: member.kind === 'person' ? 'thing' : 'person' })}>{member.kind === 'person' ? 'Make this a thing' : 'Make this a person'}</button>}
        {link && member.access === 'invited' && <div className="invite"><p>Send this link to {member.name}. It works once, for seven days.</p><input readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} /><CopyButton text={link} label="Copy the link" /></div>}
        {member.kind === 'person' && member.access !== 'login' && <button className="link" onClick={invite}>{member.access === 'invited' ? 'Make a new invite link' : `Invite ${member.name}`}</button>}
        {member.access === 'invited' && <button className="link quiet" onClick={() => { setLink(''); void change('DELETE', `${path}/invite`); }}>Cancel invite</button>}
        {member.access !== 'login' && <button className="link quiet" onClick={() => (sure ? void change('DELETE', path) : setSure(true))}>{sure ? 'Tap again to remove. Contracts stay.' : 'Remove'}</button>}
      </div>
    </details>
  );
}

function AddMember({ onDone }: { onDone: () => void }) {
  const { change } = useHousehold();
  const [name, setName] = useState('');
  const [named, setNamed] = useState(false);
  const save = async (kind: Member['kind']) => {
    if (await change('POST', '/members', { name, kind })) onDone();
    else setNamed(false);
  };
  const next = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) setNamed(true);
  };
  return named ? (
    <main className="page">
      <h1>Person or thing?</h1>
      <p className="muted">People can be invited afterwards. They don’t need a login.</p>
      <div className="answers"><button className="solid" onClick={() => save('person')}>Person</button><button className="solid" onClick={() => save('thing')}>Thing</button><button className="link" onClick={() => setNamed(false)}>Back</button></div>
    </main>
  ) : (
    <main className="page">
      <h1>What’s the name?</h1>
      <form className="form" onSubmit={next}><Field big autoFocus label="Name" value={name} onChange={setName} /><div className="answers"><button className="solid">Next</button><button type="button" className="link" onClick={onDone}>Back</button></div></form>
    </main>
  );
}
