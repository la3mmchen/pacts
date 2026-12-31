import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { costOf } from '../copy.ts';
import { Field } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import { CopyButton } from '../TaskView.tsx';
import type { Member } from '../types.ts';
import { LanguageButton } from '../LanguageButton.tsx';
import { t } from '../i18n/index.ts';

export function HouseholdPage() {
  const { members } = useHousehold();
  const [adding, setAdding] = useState(false);
  if (adding) return <AddMember onDone={() => setAdding(false)} />;
  return (
    <main className="page">
      <h1>{t.nav.household}</h1>
      {([['person', t.household.people], ['thing', t.household.things]] as const).map(([kind, title]) => {
        const own = members.filter((m) => m.kind === kind);
        return own.length > 0 && <section key={kind}><h2 className="label">{title}</h2>{own.map((m) => <MemberRow key={m.id} member={m} />)}</section>;
      })}
      <div className="answers"><button className="link" onClick={() => setAdding(true)}>{t.household.addMember}</button><a className="link quiet" href="/api/export" download>{t.household.download}</a><LanguageButton /></div>
    </main>
  );
}

function MemberRow({ member }: { member: Member }) {
  const { contracts, members, me, change } = useHousehold();
  const [link, setLink] = useState('');
  const [sure, setSure] = useState(false);
  const [newName, setNewName] = useState<string | null>(null); // null: not renaming
  const hasContracts = contracts.some((c) => c.status === 'active' && c.memberIds.includes(member.id));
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
      <summary className="row"><b>{member.name}</b>{member.kind === 'person' && <span className="muted">{t.household.access[member.access]}</span>}</summary>
      <div className="member-body">
        <p>{costOf(member, contracts, members)}</p>
        {hasContracts && <Link className="link" to={`/contracts?for=${member.id}`}>{t.household.show}</Link>}
        {member.id === me.memberId && <Link className="link" to="/password">{t.login.change}</Link>}
        {newName === null ? <button className="link" onClick={() => setNewName(member.name)}>{t.household.rename}</button> : (
          <form className="form" onSubmit={rename}>
            <Field autoFocus label={t.household.newName} value={newName} onChange={setNewName} autoComplete="off" />
            <div className="answers"><button className="solid">{t.save}</button><button type="button" className="link" onClick={() => setNewName(null)}>{t.household.cancel}</button></div>
          </form>
        )}
        {member.access !== 'login' && <button className="link" onClick={() => change('PATCH', path, { kind: member.kind === 'person' ? 'thing' : 'person' })}>{member.kind === 'person' ? t.household.toThing : t.household.toPerson}</button>}
        {link && member.access === 'invited' && <div className="invite"><p>{t.household.sendLink(member.name)}</p><input readOnly aria-label={t.household.inviteLink} value={link} onFocus={(e) => e.target.select()} /><CopyButton text={link} label={t.household.copyLink} /></div>}
        {member.kind === 'person' && member.access !== 'login' && <button className="link" onClick={invite}>{member.access === 'invited' ? t.household.newLink : t.household.invite(member.name)}</button>}
        {member.access === 'invited' && <button className="link quiet" onClick={() => { setLink(''); void change('DELETE', `${path}/invite`); }}>{t.household.cancelInvite}</button>}
        {member.access !== 'login' && <button className="link quiet" onClick={() => (sure ? void change('DELETE', path) : setSure(true))}>{sure ? t.household.removeSure : t.remove}</button>}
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
      <h1>{t.household.which}</h1>
      <p className="muted">{t.household.whichText}</p>
      <div className="answers"><button className="solid" onClick={() => save('person')}>{t.household.person}</button><button className="solid" onClick={() => save('thing')}>{t.household.thing}</button><button className="link" onClick={() => setNamed(false)}>{t.back}</button></div>
    </main>
  ) : (
    <main className="page">
      <h1>{t.household.whatName}</h1>
      <form className="form" onSubmit={next}><Field big autoFocus label={t.fields.name} value={name} onChange={setName} /><div className="answers"><button className="solid">{t.add.next}</button><button type="button" className="link" onClick={onDone}>{t.back}</button></div></form>
    </main>
  );
}
