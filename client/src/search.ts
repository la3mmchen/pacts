// Finds contracts by what people type: names, places in the notes, and phrases such as "over 50 €" or "ends 2027".
// Everything is already in the browser, so this answers while typing and asks nobody else.
import { monthYear, roundEuro } from './copy.ts';
import { parseNumber } from './draft.ts';
import { de } from './i18n/de.ts';
import { en } from './i18n/en.ts';
import { t } from './i18n/index.ts';
import { splitNotes } from './notes.ts';
import { type Contract, type Event, type Member, runs } from './types.ts';

export interface Hit {
  contract: Contract;
  why: string; // what matched, if a glance at the name does not tell
}
export interface Found {
  understood: string[]; // how phrases were read, or that this is only close
  hits: Hit[];
  pages: { to: string; name: string }[];
}
interface Household {
  contracts: Contract[];
  members: Member[];
  events: Event[];
  today: string;
}

/** Same letters for "Müll", "Muell" and "MULL". */
export const fold = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss').replace(/([aou])e/g, '$1');
const wordsIn = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const condensed = (text: string) => fold(text).replace(/[^\p{L}\p{N}]/gu, '');

/** How many letters are wrong, missing, too many or swapped. Stops counting above the limit. */
export function typos(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let [before, last] = [[] as number[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

// What people call things that are filed under another name. Categories and types share one list.
const ALSO: Record<string, string> = {
  'Phone & Internet': 'handy smartphone mobilfunk festnetz telefon dsl glasfaser wlan wifi sim mobile cell broadband',
  Mobility: 'auto kfz wagen car bahn zug bus ticket fahrrad bike parken parking leasing train',
  Leisure: 'streaming tv fernsehen fitness gym sport verein club zeitung newspaper magazin magazine musik music kino',
  Money: 'bank konto girokonto karte kreditkarte account card depot',
  home: 'wohnung haus miete strom gas wasser heizung energie rent flat house power electricity water heating energy',
  insurance: 'police schutz haftpflicht hausrat cover policy liability',
  loan: 'darlehen hypothek finanzierung schulden mortgage debt',
  saving: 'rente pension altersvorsorge vorsorge riester ruerup sparplan etf retirement savings',
  income: 'einkommen gehalt lohn verdienst arbeit job arbeitsvertrag anstellung mieteinnahmen kindergeld unterhalt salary wage employment work earnings benefit',
};
// Say nothing about which contract it is
const FILLER = new Set(wordsIn('the my our all a an of for in with and contract contracts show find me der die das den mein meine meinen unsere alle für von mit im in und vertrag verträge zeig zeige suche'));

interface Field {
  text: string;
  weight: number;
  why?: string; // shown if this is what matched
}
function fieldsOf(c: Contract, contact: Contract['contact'], members: Member[]): Field[] {
  const labels = [en, de].map((l) => `${l.categories[c.category] ?? ''} ${l.kinds[c.kind]}`).join(' ');
  const who = members.filter((m) => c.memberIds.includes(m.id));
  return [
    { text: c.name, weight: 10 }, { text: c.company, weight: 8 },
    ...who.map((m) => ({ text: m.name, weight: 7, why: `${t.contract.for} ${m.name}` })),
    { text: labels, weight: 5, why: t.categories[c.category] },
    ...c.blocks.map((b) => ({ text: b.name, weight: 9, why: b.name })),
    ...[c.reference, c.home?.meter, ...c.blocks.map((b) => b.reference)].map((text) => ({ text: text ?? '', weight: 6, why: text })),
    ...Object.values(contact).map((text) => ({ text: text ?? '', weight: 4, why: text })),
  ];
}
/** The words around a match in the notes. */
function snippet(notes: string, token: string): string {
  const text = notes.replace(/\s+/g, ' ').trim();
  const words = text.split(' ');
  const at = words.findIndex((word) => fold(word).includes(token));
  const [from, to] = [Math.max(0, at - 3), at + 5];
  return `${from ? '…' : ''}${words.slice(from, to).join(' ')}${to < words.length ? '…' : ''}`;
}

type Mode = 'text' | 'also' | 'close';
/** How well one word fits a contract, 0 if not at all. */
function fit({ c, fields, notes }: { c: Contract; fields: Field[]; notes: string }, token: string, mode: Mode): { score: number; why: string } {
  let best = { score: 0, why: '' };
  const offer = (score: number, why = '') => { if (score > best.score) best = { score, why }; };
  for (const { text, weight, why } of fields) {
    if (!text) continue;
    const words = wordsIn(text);
    if (words.includes(token)) offer(weight, why);
    else if (words.some((w) => w.startsWith(token))) offer(weight * 0.9, why);
    else if (token.length > 2 && fold(text).includes(token)) offer(weight * 0.6, why);
    else if (/\d{3}/.test(token) && condensed(text).includes(condensed(token))) offer(weight * 0.6, why);
    else if (mode === 'close' && token.length > 3) {
      const limit = token.length > 7 ? 2 : 1;
      // Also while someone is still typing: "vodaf" for "Vodafone"
      if (words.some((w) => typos(token, w, limit) <= limit || (w.length > token.length && typos(token, w.slice(0, token.length), limit) <= limit))) offer(weight * 0.3, why);
    }
  }
  if (token.length > 2 ? fold(notes).includes(token) : !FILLER.has(token) && wordsIn(notes).includes(token)) offer(2, snippet(notes, token));
  if (mode === 'also' && token.length > 1) for (const key of [c.category, c.kind]) {
    if (wordsIn(ALSO[key] ?? '').some((w) => w === token || (token.length > 3 && (w.startsWith(token) || token.startsWith(w) && w.length > 3)))) offer(3, t.categories[c.category]);
  }
  return best;
}

type Test = (c: Contract) => boolean;
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';
const PERIOD = '((?:19[5-9]\\d|20\\d\\d)(?:-\\d\\d)?)';

/** Takes phrases such as "over 50 €" out of the text and turns them into tests. */
function phrasesIn(query: string, { events, today }: Household) {
  const w = t.find;
  const tests: Test[] = [];
  const understood: string[] = [];
  let byDate = '';
  const [year, month] = [Number(today.slice(0, 4)), today.slice(0, 7)];
  const nextMonth = month.slice(5) === '12' ? `${year + 1}-01` : `${year}-${String(Number(month.slice(5)) + 1).padStart(2, '0')}`;
  let rest = query.toLowerCase().normalize('NFC');
  const take = (pattern: string, use: (...groups: string[]) => void) => {
    const found = rest.match(new RegExp(pattern, 'u'));
    if (!found) return;
    rest = rest.replace(found[0], ' ');
    use(...found.slice(1));
  };
  for (const [words, period] of [['this year|dieses jahr', year], ['next year|n(?:ä|ae)chstes jahr', year + 1], ['this month|diesen monat', month], ['next month|n(?:ä|ae)chsten monat', nextMonth]] as const)
    rest = rest.replace(new RegExp(`${START}(?:${words})${END}`, 'u'), ` ${period} `);

  const price = (sign: 1 | -1) => (number: string, yearly?: string) => {
    let amount: number | undefined;
    try {
      amount = parseNumber(number, '');
    } catch { /* not a number after all */ }
    if (amount === undefined) return;
    const limit = yearly ? amount / 12 : amount;
    tests.push((c) => c.status === 'active' && (sign > 0 ? c.monthly > limit : c.monthly < limit && c.amount > 0));
    understood.push((sign > 0 ? w.over : w.under)(yearly ? roundEuro(amount) : roundEuro(limit), Boolean(yearly)));
  };
  const amount = '\\s*€?\\s*(\\d[\\d.,]*)\\s*(?:€|euros?|eur)?(?:\\s*(a year|per year|yearly|im jahr|pro jahr|j(?:ä|ae)hrlich))?(?:\\s*(?:a month|per month|im monat|pro monat))?';
  take(`(?:${START}(?:over|above|more than|(?:ü|ue)ber|mehr als)|>)${amount}`, price(1));
  take(`(?:${START}(?:under|below|less than|unter|weniger als)|<)${amount}`, price(-1));

  const label = (period: string) => (period.length > 4 ? monthYear(`${period}-01`) : period);
  const endsOf = (c: Contract) => [c.endsOn, c.status === 'active' && runs(c) && (c.deadline?.endsOn ?? c.terms.termEnd), c.payoff].filter((d) => typeof d === 'string');
  const during = (text: string, datesOf: (c: Contract) => (string | null | undefined)[]) => (period: string) => {
    tests.push((c) => datesOf(c).some((d) => d?.startsWith(period)));
    understood.push(text.replace('{when}', label(period)));
    byDate = period;
  };
  take(`${START}(?:since|started(?: in)?|began(?: in)?|seit|begonnen(?: im?)?)\\s+${PERIOD}${END}`, during(w.began, (c) => [c.since, c.loan?.start]));
  take(`${START}(?:ends?|ending|expires?|until|endet|enden|bis|l(?:ä|ae)uft aus)(?:\\s+(?:in|im|by))?\\s+${PERIOD}${END}`, during(w.ends, endsOf));
  const alone = rest.match(new RegExp(`${START}${PERIOD}${END}`, 'u'))?.[1];
  // A year may also be part of a name or number, so that counts as well.
  if (alone) take(`${START}${alone}${END}`, () => {
    const text = condensed(alone);
    tests.push((c) => [...endsOf(c), c.since, c.saving?.payoutDate, ...events.filter((e) => e.contractId === c.id).map((e) => e.date)].some((d) => d?.startsWith(alone)) || condensed(`${c.name} ${c.reference}`).includes(text));
    understood.push(w.during.replace('{when}', label(alone)));
    byDate = alone;
  });

  const say = (words: string, text: string, test: Test) => take(`${START}(?:${words})${END}`, () => {
    tests.push(test);
    understood.push(text);
  });
  say('cancell?ed|gek(?:ü|ue)ndigte?', t.all.cancelled, (c) => c.status === 'cancelled');
  say('come back(?: to| soon)?|vorgemerkte?|noch ?mal anschauen', t.contract.revisit, (c) => c.revisit);
  say('cancel any ?time|any ?time|jederzeit(?: k(?:ü|ue)ndbar)?', t.contract.anyTime, (c) => Boolean(c.deadline?.anyTime));
  say('(?:no|without|missing) (?:cost|costs|price)|(?:ohne|fehlende) (?:kosten|preis)|kosten fehlen', t.tiredPage.noCost, (c) => c.status === 'active' && !c.amount);
  say('(?:no|without|missing) (?:a )?(?:date|end)|(?:ohne|fehlendes) datum|datum fehlt', t.ask.missing, (c) => runs(c) && c.status === 'active' && (!c.deadline || c.deadline.overdue));
  return { tests, understood, rest, byDate };
}

export function find(query: string, household: Household): Found {
  const { contracts, members, events } = household;
  const { tests, understood, rest, byDate } = phrasesIn(query, household);
  const words = [...new Set(wordsIn(rest))];
  const telling = words.filter((word) => !FILLER.has(word));
  // If there is nothing else, they count: "all contracts" is a page, and "in" may become "insurance".
  const tokens = telling.length || tests.length ? telling : words;
  if (!tokens.length && !tests.length) return { understood: [], hits: [], pages: [] };
  const possible = contracts.filter((c) => tests.every((test) => test(c))).map((c) => {
    const { shown, known } = splitNotes(c); // without the lines of the import that the app hides
    return { c, fields: fieldsOf(c, known.contact, members), notes: [shown, ...c.blocks.map((b) => b.note)].filter(Boolean).join(' · ') };
  });
  const search = (mode: Mode) => possible.flatMap((one) => {
    const fits = tokens.map((token) => fit(one, token, mode));
    if (fits.some((f) => !f.score)) return [];
    // The reason that is least obvious
    const why = [...fits].sort((a, b) => a.score - b.score).find((f) => f.why)?.why ?? '';
    return [{ contract: one.c, why, score: fits.reduce((sum, f) => sum + f.score, 0) }];
  });
  // First what is written there, then what it is about, and only then what looks similar.
  let hits = search('text');
  if (!hits.length && tokens.length) hits = search('also');
  if (!hits.length && tokens.length) {
    hits = search('close');
    if (hits.length) understood.push(t.find.close);
  }
  const nextDate = (c: Contract) => events.find((e) => e.contractId === c.id && e.date.startsWith(byDate))?.date ?? '9999';
  hits.sort((a, b) => b.score - a.score || Number(a.contract.status === 'cancelled') - Number(b.contract.status === 'cancelled') || (byDate ? nextDate(a.contract).localeCompare(nextDate(b.contract)) : 0) || b.contract.monthly - a.contract.monthly);

  const pages = [['/', t.nav.now], ['/ahead', t.nav.ahead], ['/contracts', t.allContracts], ['/overview', t.nav.overview], ['/household', t.nav.household], ['/add', t.addOne], ['/tired', t.tired], ['/ask', t.whichAsk], ['/password', t.login.change]]
    .filter(([, name]) => !tests.length && fold(query).trim().length > 2 && wordsIn(query).every((word) => wordsIn(name).some((w) => w.startsWith(word))));
  return { understood, hits: hits.map(({ contract, why }) => ({ contract, why })), pages: pages.map(([to, name]) => ({ to, name })) };
}
