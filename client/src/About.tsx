import { Link } from 'react-router';
import { companyKey } from './companies.ts';
import { cost, membersOf } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import type { Contract } from './types.ts';

/** Company and people, each leading to everything else of theirs. */
export function About({ contract: c, withCost = false }: { contract: Contract; withCost?: boolean }) {
  const { members } = useHousehold();
  const who = membersOf(c, members);
  const price = withCost && c.amount > 0 && cost(c);
  if (!c.company && !price && !who.length) return null;
  let next = 0;
  return (
    <p className="about">
      {c.company && <Link to={`/contracts?company=${encodeURIComponent(companyKey(c.company))}`}>{c.company}</Link>}
      {c.company && price && ', '}{price}
      {who.length > 0 && <>{(c.company || price) && ', '}{t.contract.for} {new Intl.ListFormat(t.locale).formatToParts(who.map((m) => m.name)).map((part, i) =>
        part.type === 'element' ? <Link key={i} to={`/contracts?for=${who[next++].id}`}>{part.value}</Link> : part.value)}</>}
    </p>
  );
}

/** A sentence with one part of it as a link. */
export function Sentence({ text, part, to }: { text: string; part: string; to: string }) {
  const at = text.indexOf(part);
  return at < 0 ? text : <>{text.slice(0, at)}<Link to={to}>{part}</Link>{text.slice(at + part.length)}</>;
}
