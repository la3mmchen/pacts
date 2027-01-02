import { type FormEvent, type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { companyKey } from './companies.ts';
import { dateOf, duration, euro, mailLink, mapLink, monthYear, shortDate, webLink } from './copy.ts';
import { Field } from './Fields.tsx';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { Copy } from './icons.tsx';
import { CopyButton } from './TaskView.tsx';
import { termShown } from './Term.tsx';
import { type Contract, runs, type Task } from './types.ts';

type Fact = [label: string, value: ReactNode];

/** Everything known about a contract, in one place. What is empty stays away, apart from ways to reach the company. */
export function Details({ contract: c, today, asked }: { contract: Contract; today: string; asked?: Task['type'] }) {
  const { change } = useHousehold();
  const w = t.contract;
  const { person, email, phone, website, address } = c.contact;
  const { termEnd, noticeValue, noticeUnit, noticeTo, renewalMonths } = c.terms;
  const term = runs(c) && c.status === 'active' && !termShown(c, asked);
  const ends = c.deadline ? (c.deadline.anyTime ? null : c.deadline.endsOn) : termEnd;
  const link = (text: string | undefined, href: string | null | undefined, away = false) => text && (href ? <a href={href} {...(away && { target: '_blank', rel: 'noreferrer' })}>{text}</a> : text);
  const number = (label: string, value?: string): Fact => [label, value && <>{value}<CopyButton key={value} text={value} label={w.copyNamed(label)} icon={<Copy />} /></>];
  const dial = phone?.replace(/[^+\d]/g, '');
  const groups: [title: string, facts: Fact[]][] = [
    [w.groups.contract, [
      number(w.contractNumber, c.reference),
      number(w.meter, c.home?.meter),
      [t.fields.kind, <Link to={`/contracts?kind=${c.kind}`}>{t.kinds[c.kind]}</Link>],
      [t.fields.category, c.category !== 'Other' && <Link to={`/contracts?category=${encodeURIComponent(c.category)}`}>{t.categories[c.category]}</Link>],
      [w.sinceLabel, !c.loan && c.since && monthYear(c.since)],
      [w.termEnds, term && ends && shortDate(ends, today)],
      [w.notice, term && noticeValue !== undefined && [noticeValue ? duration(noticeValue, noticeUnit ?? 'months') : w.noNotice, w.noticeTo[noticeTo ?? '']].filter(Boolean).join(' ')],
      [renewalMonths ? w.renews : w.after, term && ends && renewalMonths !== undefined && (renewalMonths ? duration(renewalMonths, 'months') : w.anyTime)],
      [t.fields.fixedUntil, c.loan?.fixedUntil && monthYear(c.loan.fixedUntil)],
      [t.fields.paysFrom, c.saving?.payoutDate && monthYear(c.saving.payoutDate)],
    ]],
    [w.groups.price, [
      [w.unitPrice, c.home?.unitPrice && `${c.home.unitPrice.toLocaleString(t.locale)} ct`],
      [w.basePrice, c.home?.basePrice && t.a(euro(c.home.basePrice))],
      [w.usage, c.home?.usage && w.usageOf(c.home.usage.toLocaleString(t.locale))],
      [w.deposit, c.home?.deposit && euro(c.home.deposit)],
    ]],
    [runs(c) && c.kind !== 'income' ? w.groups.provider : w.groups.contact, [
      [t.fields.company, c.company && <Link to={`/contracts?company=${encodeURIComponent(companyKey(c.company))}`}>{c.company}</Link>],
      [t.fields.contact.person, person],
      [t.fields.contact.phone, link(phone, dial && `tel:${dial}`)],
      [t.fields.contact.email, link(email, email && mailLink(email))],
      [t.fields.contact.website, link(website?.replace(/^https?:\/\/(www\.)?|\/$/g, ''), website && webLink(website), true)],
      [t.fields.contact.address, link(address, address && mapLink(address), true)],
    ]],
  ];
  const missing = REACH.filter((key) => !c.contact[key]);
  return (
    <section className="card details">
      <div className="bar"><h2>{w.details}</h2><Link className="pill small" to={`/contracts/${c.id}/edit`}>{w.editDetails}</Link></div>
      {groups.map(([title, all], i) => {
        const facts = all.filter(([, value]) => value);
        const adds = i === groups.length - 1 ? missing : [];
        return facts.length + adds.length > 0 && (
          <div key={title}>
            <h3>{title}</h3>
            <dl>
              {facts.map(([label, value]) => <div key={label} className="fact"><dt>{label}</dt><dd>{value}</dd></div>)}
              {adds.map((key) => <AddContact key={key} contract={c} what={key} />)}
            </dl>
          </div>
        );
      })}
      <p className="updated">{w.updated(dateOf(c.updatedAt))}{c.stale && <> <button type="button" className="link" onClick={() => change('POST', `/contracts/${c.id}/checked`)}>{w.stillRight}</button></>}</p>
    </section>
  );
}

const REACH = ['phone', 'email', 'address'] as const;
/** A way to reach the company that is not known yet, to add right there. */
function AddContact({ contract: c, what }: { contract: Contract; what: (typeof REACH)[number] }) {
  const { change } = useHousehold();
  const [draft, setDraft] = useState<string | null>(null);
  const label = t.fields.contact[what];
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft!.trim() || (await change('PATCH', `/contracts/${c.id}`, { contact: { ...c.contact, [what]: draft } }))) setDraft(null);
  };
  if (draft === null) return <div className="fact"><dt>{label}</dt><dd><button type="button" className="link" onClick={() => setDraft('')}>+ {t.contract.addContact(t.contract.contactWords[what])}</button></dd></div>;
  return (
    <div className="fact open">
      <dt className="sr-only">{label}</dt>
      <dd>
        <form className="form" onSubmit={save}>
          <Field label={label} value={draft} onChange={setDraft} autoFocus autoComplete="off" />
          <div className="choices-row"><button className="link">{t.save}</button><button type="button" className="link quiet" onClick={() => setDraft(null)}>{t.household.cancel}</button></div>
        </form>
      </dd>
    </div>
  );
}
