import { type ReactNode, useId } from 'react';
import { CATEGORIES, type Draft, KINDS } from './draft.ts';
import { t } from './i18n/index.ts';
import type { Member } from './types.ts';

export interface FieldsProps {
  draft: Draft;
  set: (change: Partial<Draft>) => void;
}

type Input = { label: string; value: string; onChange: (value: string) => void; type?: string; hint?: string; big?: boolean; autoFocus?: boolean; autoComplete?: string; money?: boolean };
export function Field({ label, value, onChange, type = 'text', hint, big, money, ...rest }: Input) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className={big ? 'sr-only' : undefined}>{label}</label>
      <input id={id} className={big ? 'big' : undefined} type={type} inputMode={money ? 'decimal' : undefined} value={value} placeholder={big ? label : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} {...rest} />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: (string | [string, string])[] }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (typeof o === 'string' ? [o, o] : o)).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  );
}
const Row = ({ children }: { children: ReactNode }) => <div className="field-row">{children}</div>;

export const CategoryField = ({ draft, set }: FieldsProps) => <Select label={t.fields.category} value={draft.category} onChange={(category) => set({ category })} options={CATEGORIES.map((key) => [key, t.categories[key]])} />;

export const KindField = ({ draft, set }: FieldsProps) => <Select label={t.fields.kind} value={draft.kind} onChange={(kind) => set({ kind: kind as Draft['kind'] })} options={KINDS.map((key) => [key, t.kinds[key]])} />;

export const CostFields = ({ draft, set }: FieldsProps) => (
  <Row>
    <Field label={draft.kind === 'income' ? t.fields.income : t.fields.cost} money value={draft.amount} onChange={(amount) => set({ amount })} hint={draft.kind === 'income' ? t.fields.incomeHint : undefined} />
    <Select label={t.fields.often} value={draft.frequency} onChange={(f) => set({ frequency: f as Draft['frequency'] })}
      options={Object.entries(t.fields.frequency)} />
  </Row>
);

/** What an insurance covers, or what power costs. The other kinds have nothing to add here. */
export function MoreFields({ draft, set }: FieldsProps) {
  const f = t.fields;
  if (draft.kind === 'insurance') {
    return (
      <Row>
        <Field label={f.covered} money value={draft.covered} onChange={(covered) => set({ covered })} />
        <Field label={f.deductible} money value={draft.deductible} onChange={(deductible) => set({ deductible })} hint={f.deductibleHint} />
      </Row>
    );
  }
  if (draft.kind !== 'home') return null;
  return (
    <>
      <Row>
        <Field label={f.usage} money value={draft.usage} onChange={(usage) => set({ usage })} hint={f.usageHint} />
        <Field label={f.unitPrice} money value={draft.unitPrice} onChange={(unitPrice) => set({ unitPrice })} />
        <Field label={f.basePrice} money value={draft.basePrice} onChange={(basePrice) => set({ basePrice })} />
      </Row>
      <Row>
        <Field label={f.meter} value={draft.meter} onChange={(meter) => set({ meter })} />
        <Field label={f.deposit} money value={draft.deposit} onChange={(deposit) => set({ deposit })} />
      </Row>
    </>
  );
}

/** The dates and figures that matter for this kind of contract. */
export function KindFields({ draft, set }: FieldsProps) {
  if (draft.kind === 'loan') {
    return (
      <>
        <Row>
          <Field label={t.fields.borrowed} money value={draft.principal} onChange={(principal) => set({ principal })} />
          <Field label={t.fields.rate} money value={draft.rate} onChange={(rate) => set({ rate })} />
        </Row>
        <Row>
          <Field label={t.fields.started} type="date" value={draft.start} onChange={(start) => set({ start })} />
          <Field label={t.fields.fixedUntil} type="date" value={draft.fixedUntil} onChange={(fixedUntil) => set({ fixedUntil })} hint={t.fields.fixedHint} />
        </Row>
      </>
    );
  }
  if (draft.kind === 'saving') {
    return (
      <>
        <Row>
          <Field label={t.fields.paysFrom} type="date" value={draft.payoutDate} onChange={(payoutDate) => set({ payoutDate })} />
          <Select label={t.fields.paidOut} value={draft.payoutType} onChange={(t) => set({ payoutType: t as Draft['payoutType'] })} options={Object.entries(t.fields.payout)} />
        </Row>
        <Row>
          <Field label={t.fields.expected} money value={draft.expected} onChange={(expected) => set({ expected })} />
          <Field label={t.fields.guaranteed} money value={draft.guaranteed} onChange={(guaranteed) => set({ guaranteed })} />
        </Row>
        <Field label={t.fields.paidIn} money value={draft.paidIn} onChange={(paidIn) => set({ paidIn })} hint={t.fields.paidInHint} />
      </>
    );
  }
  return (
    <>
      <Select label={t.fields.whenCancel} value={draft.cancel} onChange={(c) => set({ cancel: c as Draft['cancel'] })}
        options={Object.entries(t.fields.cancel)} />
      {draft.cancel === 'term' && (
        <>
          <Field label={t.fields.termEnd} type="date" value={draft.termEnd} onChange={(termEnd) => set({ termEnd })} />
          <Row>
            <Field label={t.fields.notice} money value={draft.noticeValue} onChange={(noticeValue) => set({ noticeValue })} />
            <Select label={t.fields.countedIn} value={draft.noticeUnit} onChange={(u) => set({ noticeUnit: u as Draft['noticeUnit'] })} options={Object.entries(t.fields.units)} />
          </Row>
          <Field label={t.fields.renewal} money value={draft.renewalMonths} onChange={(renewalMonths) => set({ renewalMonths })} hint={t.fields.renewalHint} />
          <Select label={t.fields.remind} value={draft.remind ? 'yes' : 'no'} onChange={(v) => set({ remind: v === 'yes' })} options={[['no', t.fields.remindNo], ['yes', t.fields.remindYes]]} />
        </>
      )}
    </>
  );
}

export function MemberPicker({ draft, set, members }: FieldsProps & { members: Member[] }) {
  return (
    <div className="picker" role="group" aria-label={t.fields.who}>
      {members.map((m) => {
        const on = draft.memberIds.includes(m.id);
        return (
          <button key={m.id} type="button" aria-pressed={on} onClick={() => set({ memberIds: on ? draft.memberIds.filter((id) => id !== m.id) : [...draft.memberIds, m.id] })}>
            <span>{m.name}</span><span aria-hidden="true">{on ? '✓' : '+'}</span>
          </button>
        );
      })}
    </div>
  );
}
