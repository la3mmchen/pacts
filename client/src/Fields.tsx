import { type ReactNode, useId } from 'react';
import { CATEGORIES, type Draft } from './draft.ts';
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

export const CategoryField = ({ draft, set }: FieldsProps) => <Select label="Filed under" value={draft.category} onChange={(category) => set({ category })} options={CATEGORIES} />;

export const CostFields = ({ draft, set }: FieldsProps) => (
  <Row>
    <Field label="Cost in €" money value={draft.amount} onChange={(amount) => set({ amount })} />
    <Select label="How often" value={draft.frequency} onChange={(f) => set({ frequency: f as Draft['frequency'] })}
      options={[['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly'], ['weekly', 'Weekly'], ['bi-weekly', 'Every two weeks'], ['one-time', 'Once']]} />
  </Row>
);

/** The dates and figures that matter for this kind of contract. */
export function KindFields({ draft, set }: FieldsProps) {
  if (draft.kind === 'loan') {
    return (
      <>
        <Row>
          <Field label="Amount borrowed in €" money value={draft.principal} onChange={(principal) => set({ principal })} />
          <Field label="Interest rate in %" money value={draft.rate} onChange={(rate) => set({ rate })} />
        </Row>
        <Row>
          <Field label="Started on" type="date" value={draft.start} onChange={(start) => set({ start })} />
          <Field label="Rate fixed until" type="date" value={draft.fixedUntil} onChange={(fixedUntil) => set({ fixedUntil })} hint="Leave empty if it’s fixed to the end" />
        </Row>
      </>
    );
  }
  if (draft.kind === 'saving') {
    return (
      <>
        <Row>
          <Field label="Pays out from" type="date" value={draft.payoutDate} onChange={(payoutDate) => set({ payoutDate })} />
          <Select label="Paid out" value={draft.payoutType} onChange={(t) => set({ payoutType: t as Draft['payoutType'] })} options={[['monthly', 'Every month'], ['once', 'All at once']]} />
        </Row>
        <Row>
          <Field label="Expected in €" money value={draft.expected} onChange={(expected) => set({ expected })} />
          <Field label="Guaranteed in €" money value={draft.guaranteed} onChange={(guaranteed) => set({ guaranteed })} />
        </Row>
        <Field label="Paid in so far in €" money value={draft.paidIn} onChange={(paidIn) => set({ paidIn })} hint="You find all this in your yearly statement" />
      </>
    );
  }
  return (
    <>
      <Select label="When can you cancel?" value={draft.cancel} onChange={(c) => set({ cancel: c as Draft['cancel'] })}
        options={[['unknown', 'Not sure'], ['any-time', 'Any time'], ['term', 'At the end of a term']]} />
      {draft.cancel === 'term' && (
        <>
          <Field label="Current term ends on" type="date" value={draft.termEnd} onChange={(termEnd) => set({ termEnd })} />
          <Row>
            <Field label="Notice" money value={draft.noticeValue} onChange={(noticeValue) => set({ noticeValue })} />
            <Select label="Counted in" value={draft.noticeUnit} onChange={(u) => set({ noticeUnit: u as Draft['noticeUnit'] })} options={[['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months']]} />
          </Row>
          <Field label="Then it runs on for (months)" money value={draft.renewalMonths} onChange={(renewalMonths) => set({ renewalMonths })} hint="0 if you can cancel any time after that" />
          <Select label="Remind you before it renews?" value={draft.remind ? 'yes' : 'no'} onChange={(v) => set({ remind: v === 'yes' })} options={[['no', 'No, let it run'], ['yes', 'Yes, ask me first']]} />
        </>
      )}
    </>
  );
}

export function MemberPicker({ draft, set, members }: FieldsProps & { members: Member[] }) {
  return (
    <div className="picker" role="group" aria-label="Who or what is it for?">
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
