import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Chart } from '../Chart.tsx';
import { companyKey } from '../companies.ts';
import { cost, costSoFar, euro, eventMessage, mailLink, mapLink, membersOf, monthYear, roundEuro, savingMessage, shortDate, webLink, year } from '../copy.ts';
import { Documents } from '../DocumentLink.tsx';
import { Field } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { Notes } from '../Notes.tsx';
import { withOldDetails } from '../notes.ts';
import { CopyButton, TaskView } from '../TaskView.tsx';
import { TermsForm } from '../TermsForm.tsx';
import type { Contact, Contract, Task } from '../types.ts';

function headline(c: Contract, today: string) {
  const w = t.contract;
  const date = (value: string) => shortDate(value, today);
  const say = (text: string) => ({ title: c.name, text });
  if (c.status === 'cancelled') return say(c.endsOn ? w.cancelledUntil(date(c.endsOn)) : w.cancelled);
  if (c.kind === 'saving') return savingMessage(c);
  if (c.kind === 'loan') {
    if (!c.loan) return say(w.addLoan);
    return c.payoff ? { title: t.messages.paidOff(year(c.payoff)), text: t.messages.sameRate(c.name) } : say(w.neverPaidOff);
  }
  const d = c.deadline;
  if (!d && c.terms.termEnd && c.terms.termEnd >= today) return say(t.messages.runsUntil(date(c.terms.termEnd), c.keep));
  if (c.keep && (!d || d.overdue)) return say(w.keeping);
  if (!d) return say(w.addCancel);
  if (d.overdue) return say(w.termOver(date(d.endsOn!)));
  return say(d.anyTime ? t.anyTime : w.by(date(d.cancelBy!), c.terms.renewalMonths));
}

/** From the question people come with to the details: what is it, what does it cost, where does it stand, what did I note. */
export function ContractPage() {
  const { contracts, tasks, today, paperless, change } = useHousehold();
  const id = Number(useParams().id);
  const stored = contracts.find((x) => x.id === id);
  if (!stored) return <Navigate to="/contracts" replace />;
  const c = withOldDetails(stored);
  const task = tasks.find((x) => x.contractId === id);
  const w = t.contract;
  const cancel = async () => {
    // The letter shows up at the top.
    if (await change('POST', `/contracts/${id}/decisions`, { choice: 'cancel' })) window.scrollTo(0, 0);
  };

  return (
    <main className="page contract">
      <div className="bar"><Link className="link" to="/contracts">{t.allContracts}</Link><Link className="link" to={`/contracts/${id}/edit`}>{w.editAll}</Link></div>
      <div className="columns">
        <div className="lead">
          {task ? <><TaskView key={task.type} task={task} contract={c} bare onDone={() => {}} /><About contract={c} /></> : <header><h1>{c.name}</h1><About contract={c} /></header>}
          <Cost contract={c} today={today} />
          {c.kind === 'running' || c.status === 'cancelled' ? <Status key={id} contract={c} today={today} asked={task?.type} /> : <Plan key={id} contract={c} today={today} asked={Boolean(task)} />}
        </div>
        <Notes key={`notes${id}`} contract={stored} />
        <aside>
          <Details key={id} contract={c} today={today} />
          {c.kind === 'running' && c.status === 'active' && !task && <div className="last"><button className="link quiet" onClick={cancel}>{w.cancel}</button></div>}
        </aside>
        {paperless && <Documents key={`documents${id}`} contract={c} />}
      </div>
    </main>
  );
}

/** Company and people, each leading to everything else of theirs. */
function About({ contract: c }: { contract: Contract }) {
  const { members } = useHousehold();
  const who = membersOf(c, members);
  if (!c.company && !who.length) return null;
  let next = 0;
  return (
    <p className="about">
      {c.company && <Link to={`/contracts?company=${encodeURIComponent(companyKey(c.company))}`}>{c.company}</Link>}
      {who.length > 0 && <>{c.company && ', '}{t.contract.for} {new Intl.ListFormat(t.locale).formatToParts(who.map((m) => m.name)).map((part, i) =>
        part.type === 'element' ? <Link key={i} to={`/contracts?for=${who[next++].id}`}>{part.value}</Link> : part.value)}</>}
    </p>
  );
}

function Cost({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const soFar = costSoFar(c, today);
  const more = [
    c.amount > 0 && c.frequency !== 'monthly' && c.frequency !== 'one-time' && `${t.a(euro(c.monthly))}.`,
    c.since && !c.loan && (soFar ? w.soFar(roundEuro(soFar), monthYear(c.since)) : w.since(monthYear(c.since))),
    c.loan && w.loan(roundEuro(c.loan.principal), year(c.loan.start), t.percent(c.loan.rate)),
  ].filter(Boolean).join(' ');
  if (!c.amount && !more) return null;
  return <div className="cost">{c.amount > 0 && <p className="price">{cost(c)}</p>}{more && <p className="muted">{more}</p>}</div>;
}

/** Where a contract stands, with what can be done about it right below. */
function Status({ contract: c, today, asked }: { contract: Contract; today: string; asked?: Task['type'] }) {
  const { change } = useHousehold();
  const [adding, setAdding] = useState(false);
  const w = t.contract;
  const path = `/contracts/${c.id}`;
  const undated = !c.deadline || c.deadline.overdue;
  const ask = c.status === 'active' && c.deadline?.cancelBy && !c.deadline.overdue && (
    <button className="switch" role="switch" aria-checked={c.remind} onClick={() => change('PATCH', path, { remind: !c.remind, keep: false })}>{w.askMe}<i aria-hidden="true" /></button>
  );
  // The question itself is already at the top of the page.
  if (asked) return asked === 'decide' && ask ? <section className="panel">{ask}</section> : null;
  if (c.status === 'cancelled') return <section className="panel"><p>{headline(c, today).text}</p><div><button className="link" onClick={() => change('DELETE', `${path}/decisions/latest`)}>{w.undoCancel}</button></div></section>;
  if (adding && undated && !c.keep) return <section className="panel"><p>{headline(c, today).text}</p><TermsForm contract={c}><button type="button" className="link" onClick={() => setAdding(false)}>{t.back}</button></TermsForm></section>;
  return (
    <section className="panel">
      <p>{headline(c, today).text}</p>
      {ask}
      {undated && (
        <div>
          {!c.keep && <button className="link" onClick={() => setAdding(true)}>{w.addDate}</button>}
          <button className="link" onClick={() => change('PATCH', path, { keep: !c.keep, remind: false })}>{c.keep ? w.notSure : t.keeping}</button>
        </div>
      )}
    </section>
  );
}

/** Loans and savings: how it goes on over the years. */
function Plan({ contract: c, today, asked }: { contract: Contract; today: string; asked: boolean }) {
  const { title, text } = headline(c, today);
  return (
    <section className="plan">
      {title !== c.name && <h2>{title}</h2>}
      <p>{text}</p>
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paidIn'} label={c.loan ? t.chart.leftOf(c.name) : t.chart.paidInto(c.name)} />}
      {c.rateEnd && c.rateEnd >= today && !asked && <p>{eventMessage({ type: 'rate', date: c.rateEnd, contractId: c.id }, c, today).text}</p>}
    </section>
  );
}

const length = (value: number, unit: 'days' | 'weeks' | 'months') => new Intl.NumberFormat(t.locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: 'long' }).format(value);

/** Everything known about a contract, in one place. What is empty stays away. */
function Details({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const { person, email, phone, website, address } = c.contact;
  const { termEnd, noticeValue, noticeUnit, noticeTo, renewalMonths } = c.terms;
  const active = c.kind === 'running' && c.status === 'active';
  const ends = c.deadline ? (c.deadline.anyTime ? null : c.deadline.endsOn) : termEnd;
  const link = (text: string | undefined, href: string | null | undefined, away = false) => text && (href ? <a href={href} {...(away && { target: '_blank', rel: 'noreferrer' })}>{text}</a> : text);
  const dial = phone?.replace(/[^+\d]/g, '');
  const facts: [string, ReactNode][] = [
    [w.termEnds, active && ends && shortDate(ends, today)],
    [w.notice, active && noticeValue !== undefined && [noticeValue ? length(noticeValue, noticeUnit ?? 'months') : w.noNotice, w.noticeTo[noticeTo ?? '']].filter(Boolean).join(' ')],
    [renewalMonths ? w.renews : w.after, active && ends && renewalMonths !== undefined && (renewalMonths ? length(renewalMonths, 'months') : w.anyTime)],
    [t.fields.fixedUntil, c.loan?.fixedUntil && monthYear(c.loan.fixedUntil)],
    [t.fields.paysFrom, c.saving?.payoutDate && monthYear(c.saving.payoutDate)],
    [w.sinceLabel, !c.loan && c.since && monthYear(c.since)],
    [w.number, c.reference && <>{c.reference} <CopyButton key={c.reference} text={c.reference} label={w.copy} /></>],
    [t.fields.category, c.category !== 'Other' && <Link to={`/contracts?category=${encodeURIComponent(c.category)}`}>{t.categories[c.category]}</Link>],
  ];
  const reach: [string, ReactNode][] = [
    [t.fields.contact.person, person],
    [t.fields.contact.phone, link(phone, dial && `tel:${dial}`)],
    [t.fields.contact.email, link(email, email && mailLink(email))],
    [t.fields.contact.website, link(website?.replace(/^https?:\/\/(www\.)?|\/$/g, ''), website && webLink(website), true)],
    [t.fields.contact.address, link(address, address && mapLink(address), true)],
  ];
  const cells = (list: [string, ReactNode][], wide = '') => list.filter(([, value]) => value).map(([key, value]) => <div key={key} className={wide}><dt>{key}</dt><dd>{value}</dd></div>);
  return (
    <section className="details">
      <h2>{w.details}</h2>
      <dl>{cells(facts)}{cells(reach, 'wide')}</dl>
      <AddContact contract={c} />
    </section>
  );
}

const REACH = ['phone', 'email', 'address'] as const;
/** One quiet link for whatever is missing. */
function AddContact({ contract: c }: { contract: Contract }) {
  const { change } = useHousehold();
  const [draft, setDraft] = useState<Contact | null>(null);
  const missing = REACH.filter((key) => !c.contact[key]);
  if (!missing.length) return null;
  if (!draft) return <button className="link" onClick={() => setDraft({})}>{t.contract.addContact(new Intl.ListFormat(t.locale, { type: 'disjunction' }).format(missing.map((key) => t.contract.contactWords[key])))}</button>;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const added = Object.fromEntries(Object.entries(draft).filter(([, value]) => value?.trim()));
    if (!Object.keys(added).length || (await change('PATCH', `/contracts/${c.id}`, { contact: { ...c.contact, ...added } }))) setDraft(null);
  };
  return (
    <form className="form" onSubmit={save}>
      {missing.map((key) => <Field key={key} label={t.fields.contact[key]} value={draft[key] ?? ''} onChange={(value) => setDraft({ ...draft, [key]: value })} autoComplete="off" />)}
      <div className="choices-row"><button className="link">{t.save}</button><button type="button" className="link quiet" onClick={() => setDraft(null)}>{t.household.cancel}</button></div>
    </form>
  );
}
