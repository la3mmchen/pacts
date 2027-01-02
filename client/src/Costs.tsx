import { type FormEvent, useState } from 'react';
import { costSoFar, detailsOf, euro, exactEuro, monthYear, paymentGap, pricesOf, roundEuro, wholeEuro, year } from './copy.ts';
import { parseNumber, toDraft } from './draft.ts';
import { Field } from './Fields.tsx';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { Warning } from './icons.tsx';
import { Letter } from './TaskView.tsx';
import type { Contract } from './types.ts';

const Stat = ({ label, value, note }: { label: string; value: string; note: string }) => <div className="stat"><dt>{label}</dt><dd><b>{value}</b> {note}</dd></div>;

/** What a contract costs, and for power and gas whether the monthly payment is enough. */
export function Costs({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const gap = paymentGap(c);
  const soFar = costSoFar(c, today);
  const regular = c.amount > 0 && c.frequency !== 'one-time';
  const perMonth = regular && c.frequency !== 'monthly';
  const more = [
    !(c.endsOn && c.endsOn < today) && pricesOf(c),
    gap && soFar > 0 && w.soFar(roundEuro(soFar), monthYear(c.since!)),
    c.loan && w.loan(roundEuro(c.loan.principal), year(c.loan.start), t.percent(c.loan.rate)),
    c.status === 'active' && detailsOf(c),
  ].filter(Boolean).join(' ');
  if (gap) return <Payment key={c.energy!.need} contract={c} gap={gap} more={more} />;
  if (!c.amount && !more) return null;
  return (
    <section className="card costs">
      <h2>{w.costs[c.kind === 'income' || c.kind === 'saving' || c.kind === 'loan' ? c.kind : 'cost']}</h2>
      {c.amount > 0 && (
        <dl className="stats">
          <Stat label={c.kind === 'income' ? w.youGet : w.youPay} value={euro(c.amount)} note={t.frequency[c.frequency]} />
          {regular && <Stat label={w.thats} value={euro(perMonth ? c.monthly : c.monthly * 12)} note={t.frequency[perMonth ? 'monthly' : 'yearly']} />}
          {soFar > 0 && <Stat label={w.soFarLabel} value={w.about(roundEuro(soFar))} note={w.sinceWhen(monthYear(c.since!))} />}
        </dl>
      )}
      {more && <p className="muted">{more}</p>}
    </section>
  );
}

/** The payment does not fit the usage: by how much, why, and what can be done about it. */
function Payment({ contract: c, gap, more }: { contract: Contract; gap: 'low' | 'high'; more: string }) {
  const [open, setOpen] = useState<'letter' | 'usage' | null>(null);
  const w = t.contract;
  const say = w[gap];
  const { need, short } = c.energy!;
  const { usage, unitPrice, basePrice } = c.home!;
  const rest = Math.abs(need - c.monthly);
  const [part, missing] = [say.part(wholeEuro(Math.min(need, c.monthly))), say.rest(wholeEuro(rest))];
  const diff = roundEuro(Math.abs(short));
  const toggle = (what: 'letter' | 'usage') => () => setOpen(open === what ? null : what);
  return (
    <section className={`card costs ${gap}`}>
      <div>
        <h2>{gap === 'low' && <Warning />}{say.title}</h2>
        <p>{say.text(roundEuro(need), exactEuro(c.monthly), diff)}</p>
      </div>
      <dl className="stats">
        <Stat label={w.youPay} value={euro(c.monthly)} note={t.frequency.monthly} />
        <Stat label={w.reallyCosts} value={w.about(roundEuro(need))} note={t.frequency.monthly} />
        <Stat label={say.yearEnd} value={w.about(diff)} note={w.atYearEnd} />
      </dl>
      <div className="split">
        <div className="split-line" aria-hidden="true"><i style={{ flexGrow: Math.min(need, c.monthly) }} /><i style={{ flexGrow: rest }} /></div>
        <div className="split-text"><span style={{ flexGrow: Math.min(need, c.monthly) }}>{part}</span> <span style={{ flexGrow: rest }}>{missing}</span></div>
        <p className="muted">{w.sum(usage!.toLocaleString(t.locale), unitPrice!.toLocaleString(t.locale), basePrice ? euro(basePrice) : '', wholeEuro(need * 12))}</p>
        {more && <p className="muted">{more}</p>}
      </div>
      <div className="actions">
        <button type="button" className="pill dark" aria-expanded={open === 'letter'} onClick={toggle('letter')}>{say.ask(c.company, wholeEuro(need))}</button>
        <button type="button" className="pill" aria-expanded={open === 'usage'} onClick={toggle('usage')}>{w.updateUsage}</button>
      </div>
      {open === 'letter' && <div className="actions"><Letter contract={c} path="payment-letter" subject="Abschlag" /></div>}
      {open === 'usage' && <Usage contract={c} onDone={() => setOpen(null)} />}
    </section>
  );
}

function Usage({ contract: c, onDone }: { contract: Contract; onDone: () => void }) {
  const { change } = useHousehold();
  const [draft, setDraft] = useState(() => toDraft(c).usage);
  const [problem, setProblem] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      const usage = parseNumber(draft, t.problems.labels.usage);
      if (!usage || (await change('PATCH', `/contracts/${c.id}`, { home: { ...c.home, usage } }))) onDone();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <form className="form" onSubmit={save}>
      <Field label={t.fields.usage} hint={t.fields.usageHint} money autoFocus value={draft} onChange={setDraft} />
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="choices-row"><button className="link">{t.save}</button><button type="button" className="link quiet" onClick={onDone}>{t.household.cancel}</button></div>
    </form>
  );
}
