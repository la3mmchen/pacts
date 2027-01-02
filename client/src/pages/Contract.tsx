import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Chart } from '../Chart.tsx';
import { About } from '../About.tsx';
import { companyKey } from '../companies.ts';
import { cost, costSoFar, coversOf, dateOf, detailsOf, euro, eventMessage, fixedEnd, growthOf, isKept, keptText, mailLink, mapLink, monthYear, pricesOf, progressOf, roundEuro, willAsk, savingMessage, shortDate, webLink, year } from '../copy.ts';
import { Documents } from '../DocumentLink.tsx';
import { Field } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { Notes } from '../Notes.tsx';
import { withOldDetails } from '../notes.ts';
import { toList } from '../place.ts';
import { CopyButton, TaskView } from '../TaskView.tsx';
import { TermsForm } from '../TermsForm.tsx';
import { Statements } from '../Statements.tsx';
import { type Contact, type Contract, runs, type Task } from '../types.ts';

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
  const end = fixedEnd(c, today);
  if (end) return say(t.messages.runsUntil(date(end), isKept(c) || Boolean(d)));
  if (isKept(c)) return say(keptText(c));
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
      <div className="bar"><Link className="link" {...toList()}>{t.allContracts}</Link><Link className="link" to={`/contracts/${id}/edit`}>{w.editAll}</Link></div>
      <div className="columns">
        <div className="lead">
          {task ? <><TaskView key={`${id}${task.type}`} task={task} contract={c} bare onDone={() => {}} /><About contract={c} /></> : <header><h1>{c.name}</h1><About contract={c} /></header>}
          <Cost contract={c} today={today} />
          <Blocks contract={c} />
          {runs(c) || c.status === 'cancelled' ? <Status key={id} contract={c} today={today} asked={task?.type} /> : <Plan key={id} contract={c} today={today} asked={Boolean(task)} />}
          <button className="switch" role="switch" aria-checked={c.revisit} onClick={() => change('PATCH', `/contracts/${id}`, { revisit: !c.revisit })}>{w.revisit}<i aria-hidden="true" /></button>
        </div>
        <Notes key={`notes${id}`} contract={stored} />
        <aside>
          <Details key={id} contract={c} today={today} />
          {runs(c) && c.status === 'active' && !task && <div className="last"><button className="link quiet" onClick={cancel}>{w.cancel}</button></div>}
        </aside>
        {paperless && <Documents key={`documents${id}`} contract={c} />}
      </div>
    </main>
  );
}

function Cost({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const soFar = costSoFar(c, today);
  const more = [
    c.amount > 0 && c.frequency !== 'monthly' && c.frequency !== 'one-time' && `${t.a(euro(c.monthly))}.`,
    !(c.endsOn && c.endsOn < today) && pricesOf(c),
    c.since && !c.loan && (soFar ? w.soFar(roundEuro(soFar), monthYear(c.since)) : w.since(monthYear(c.since))),
    c.loan && w.loan(roundEuro(c.loan.principal), year(c.loan.start), t.percent(c.loan.rate)),
    c.status === 'active' && detailsOf(c),
  ].filter(Boolean).join(' ');
  if (!c.amount && !more) return null;
  return <div className="cost">{c.amount > 0 && <p className="price">{cost(c)}</p>}{more && <p className="muted">{more}</p>}</div>;
}

/** The insurances in one contract. What each costs is part of the price above. */
function Blocks({ contract: c }: { contract: Contract }) {
  const w = t.contract;
  if (!c.blocks.length) return null;
  return (
    <section className="blocks">
      <h2>{w.blocks}</h2>
      <ul>
        {c.blocks.map((b, i) => {
          const covers = coversOf(b);
          return (
            <li key={i} className="block">
              <div className="bar"><h3>{b.name}</h3>{b.amount ? <span>{cost({ amount: b.amount, frequency: c.frequency })}</span> : null}</div>
              {covers && <p>{covers}</p>}
              {b.note && <p className="notes muted">{b.note}</p>}
              {b.reference && <p className="muted">{w.number} {b.reference} <CopyButton text={b.reference} label={w.copy} /></p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Where a contract stands, with what can be done about it right below. */
function Status({ contract: c, today, asked }: { contract: Contract; today: string; asked?: Task['type'] }) {
  const { change } = useHousehold();
  const [adding, setAdding] = useState(false);
  const w = t.contract;
  const path = `/contracts/${c.id}`;
  const undated = !c.deadline || c.deadline.overdue;
  const income = c.kind === 'income';
  const kept = isKept(c);
  const ask = c.status === 'active' && c.deadline?.cancelBy && !c.deadline.overdue && (
    <button className="switch" role="switch" aria-checked={c.remind} onClick={() => change('PATCH', path, { remind: !c.remind, keep: false })}>{w.askMe}<i aria-hidden="true" /></button>
  );
  // The question itself is already at the top of the page.
  if (asked) return asked === 'decide' && ask ? <section className="panel">{ask}</section> : null;
  if (c.status === 'cancelled') return <section className="panel"><p>{headline(c, today).text}</p><div><button className="link" onClick={() => change('DELETE', `${path}/decisions/latest`)}>{w.undoCancel}</button></div></section>;
  if (adding && undated && !kept) return <section className="panel"><p>{headline(c, today).text}</p><TermsForm contract={c}><button type="button" className="link" onClick={() => setAdding(false)}>{t.back}</button></TermsForm></section>;
  return (
    <section className="panel">
      <p>{headline(c, today).text}</p>
      {(!kept || income) && ask}
      {!willAsk(c) && !(income && kept) && (
        <div>
          {undated && !kept && <button className="link" onClick={() => setAdding(true)}>{w.addDate}</button>}
          <button className="link" onClick={() => change('PATCH', path, { keep: !kept, remind: false })}>{kept ? w.notSure : t.keeping}</button>
        </div>
      )}
    </section>
  );
}

/** Loans and savings: how it goes on over the years. */
function Plan({ contract: c, today, asked }: { contract: Contract; today: string; asked: boolean }) {
  const { title, text } = headline(c, today);
  // Without these, there is no chart or no amount to look forward to
  const noStart = c.kind === 'saving' && !c.since && c.saving?.paidIn === undefined && !c.statements.length;
  const missing = c.kind === 'loan' ? !c.series : noStart || !c.saving?.payoutDate || !c.saving.expected;
  return (
    <section className="plan">
      {title !== c.name && <h2>{title}</h2>}
      <p>{text}{noStart && ` ${t.contract.addStart}`}</p>
      {missing && <p><Link to={`/contracts/${c.id}/edit`}>{t.contract.addDetails}</Link></p>}
      {c.progress && <div className="progress"><p>{progressOf(c.progress)}</p><div aria-hidden="true"><i style={{ width: `${c.progress.share * 100}%` }} /></div></div>}
      {c.growth && <p>{growthOf(c)}</p>}
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paidIn'} label={c.loan ? t.chart.leftOf(c.name) : t.chart.paidInto(c.name)} />}
      {c.rateEnd && c.rateEnd >= today && !asked && <p>{eventMessage({ type: 'rate', date: c.rateEnd, contractId: c.id }, c, today).text}</p>}
      {(c.loan || c.kind === 'saving') && <Statements contract={c} />}
    </section>
  );
}

const length = (value: number, unit: 'days' | 'weeks' | 'months') => new Intl.NumberFormat(t.locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: 'long' }).format(value);

/** Everything known about a contract, in one place. What is empty stays away. */
function Details({ contract: c, today }: { contract: Contract; today: string }) {
  const { change } = useHousehold();
  const w = t.contract;
  const { person, email, phone, website, address } = c.contact;
  const { termEnd, noticeValue, noticeUnit, noticeTo, renewalMonths } = c.terms;
  const active = runs(c) && c.status === 'active';
  const ends = c.deadline ? (c.deadline.anyTime ? null : c.deadline.endsOn) : termEnd;
  const link = (text: string | undefined, href: string | null | undefined, away = false) => text && (href ? <a href={href} {...(away && { target: '_blank', rel: 'noreferrer' })}>{text}</a> : text);
  const dial = phone?.replace(/[^+\d]/g, '');
  const facts: [string, ReactNode][] = [
    [w.termEnds, active && ends && shortDate(ends, today)],
    [w.notice, active && noticeValue !== undefined && [noticeValue ? length(noticeValue, noticeUnit ?? 'months') : w.noNotice, w.noticeTo[noticeTo ?? '']].filter(Boolean).join(' ')],
    [renewalMonths ? w.renews : w.after, active && ends && renewalMonths !== undefined && (renewalMonths ? length(renewalMonths, 'months') : w.anyTime)],
    [t.fields.fixedUntil, c.loan?.fixedUntil && monthYear(c.loan.fixedUntil)],
    [t.fields.paysFrom, c.saving?.payoutDate && monthYear(c.saving.payoutDate)],
    [w.meter, c.home?.meter && <>{c.home.meter} <CopyButton key={c.home.meter} text={c.home.meter} label={w.copy} /></>],
    [w.usage, !c.energy && c.home?.usage && `${c.home.usage.toLocaleString(t.locale)} kWh`],
    [w.unitPrice, c.home?.unitPrice && `${c.home.unitPrice.toLocaleString(t.locale)} ct`],
    [w.basePrice, c.home?.basePrice && t.a(euro(c.home.basePrice))],
    [w.deposit, c.home?.deposit && euro(c.home.deposit)],
    [w.sinceLabel, !c.loan && c.since && monthYear(c.since)],
    [t.fields.company, c.company && <Link to={`/contracts?company=${encodeURIComponent(companyKey(c.company))}`}>{c.company}</Link>],
    [w.number, c.reference && <>{c.reference} <CopyButton key={c.reference} text={c.reference} label={w.copy} /></>],
    [t.fields.kind, <Link to={`/contracts?kind=${c.kind}`}>{t.kinds[c.kind]}</Link>],
    [t.fields.category, c.category !== 'Other' && <Link to={`/contracts?category=${encodeURIComponent(c.category)}`}>{t.categories[c.category]}</Link>],
    [w.updated, <>{dateOf(c.updatedAt)}{c.stale && <> <button className="link" onClick={() => change('POST', `/contracts/${c.id}/checked`)}>{w.stillRight}</button></>}</>],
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
