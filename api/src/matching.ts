// Decides which documents may belong to a contract, by their title and sender only.
// Words inside a document say little: a card statement lists everything that was paid with the card.

/** Same letters for "Müller", "Mueller" and "MULLER". */
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss').replace(/([aou])e/g, '$1');
/** "Lindner & Partner" and "1&1" are also written with "und". A plus at the end, as in "Disney+", is dropped. */
const tokensOf = (text: string) => fold(text.replace(/(?<=[\p{L}\p{N}])\s*[&+]\s*(?=[\p{L}\p{N}])/gu, ' und ')).match(/[\p{L}\p{N}]+/gu) ?? [];
const setOf = (words: string) => new Set(tokensOf(words));

const LEGAL = setOf('ag gmbh mbh se kg kgaa ohg ug gbr eg ev vvag ab bv ltd limited inc llc plc co sarl sa');
const SMALL = setOf('und and oder the der die das den dem des für von vom mit im in am an zu zum zur of for de la');
// In the names of many companies and contracts, so they do not tell which one it is
const VAGUE = setOf(`plus premium basic basis standard classic komfort comfort family familie privat private abo abonnement subscription membership mitgliedschaft mitglied
  vertrag verträge contract tarif plan paket service services versicherung versicherungen versicherungs insurance bank deutschland germany deutsche deutscher deutsches german
  europe europa group gruppe company holding international online digital hausverwaltung verwaltung immobilien card karte jahreskarte account konto`);
// What contracts are about, one thing per line with its other names. They fit a document of any company, so they only count as long as the company is not known.
const TOPICS = new Map(`strom electricity power
  gas heizung heating wärme fernwärme
  energie energy
  wasser abwasser trinkwasser water
  internet dsl glasfaser wlan festnetz telefon
  handy mobile mobilfunk smartphone phone sim tablet
  kfz auto car teilkasko vollkasko kraftfahrtversicherung
  hausrat hausratversicherung
  haftpflicht privathaftpflicht haftpflichtversicherung
  rechtsschutz rechtsschutzversicherung
  wohngebäude wohngebäudeversicherung gebäudeversicherung
  zahnzusatz zahnzusatzversicherung
  krankenkasse krankenversicherung
  unfall unfallversicherung
  berufsunfähigkeit berufsunfähigkeitsversicherung bu
  risikoleben lebensversicherung
  reise travel reiseversicherung
  miete mietvertrag rent wohnung flat
  garage stellplatz
  girokonto giro kontoauszug
  tagesgeld festgeld
  depot wertpapierdepot
  kreditkarte visa mastercard
  kredit darlehen loan baufinanzierung hypothek mortgage zinsbindung
  leasing
  rente betriebsrente riester rürup pension altersvorsorge
  bausparen bausparvertrag
  kita
  gym fitness
  rundfunkbeitrag rundfunkbeiträge gez beitragsservice
  gehalt gehaltsabrechnung lohn lohnabrechnung entgeltabrechnung salary payslip job arbeitsvertrag anstellung employment`.split('\n').flatMap((line, i) => tokensOf(line).map((word) => [word, i] as const)));

const isTelling = (word: string) => word.length > 2 && !LEGAL.has(word) && !SMALL.has(word) && !VAGUE.has(word);
const unique = (words: string[]) => [...new Set(words)];

interface Text {
  words: Set<string>;
  joined: Set<string>; // neighbours written as one: "Rhein Energie" is "RheinEnergie", and "E.ON" is "EON"
}
function read(text: string): Text {
  const tokens = tokensOf(text);
  const joined = new Set<string>();
  for (let from = 0; from < tokens.length; from++) for (let to = from + 1; to <= Math.min(tokens.length, from + 5); to++) joined.add(tokens.slice(from, to).join(''));
  return { words: new Set(tokens), joined };
}

/** A name that has to be there as a whole: every word that tells something, or all of it written as one. */
interface Name {
  telling: string[];
  asOne: string;
}
const has = ({ words, joined }: Text, { telling, asOne }: Name) => (asOne.length > 1 && joined.has(asOne)) || (telling.length > 0 && telling.every((word) => words.has(word)));
/** What a text is about, also inside longer words: "Stromabrechnung". The longest name counts, so "Kreditkartenabrechnung" is not about a loan. */
const topicsIn = (words: Iterable<string>) =>
  new Set([...words].flatMap((word) => {
    const named = [...TOPICS.keys()].filter((topic) => word === topic || (topic.length > 4 && (word.startsWith(topic) || word.endsWith(topic))));
    return named.length ? [TOPICS.get(named.reduce((a, b) => (b.length > a.length ? b : a)))!] : [];
  }));

export interface Matcher {
  /** Parts of words to ask for in titles. Without umlauts, which databases and people write differently. */
  ask: string[];
  /** Whether a sender is the company, or carries the name of the contract. */
  isSender: (sender: string) => boolean;
  /** 0: does not belong to the contract. More is better. */
  score: (title: string, sender: string | null) => number;
}

/** `people`: the names of a household say nothing about a document. */
export function matcher(company: string, name: string, people: string[] = []): Matcher {
  const ignored = new Set(people.flatMap(tokensOf));
  const companyTokens = tokensOf(company).filter((word) => !LEGAL.has(word));
  const nameTokens = tokensOf(name).filter((word) => !ignored.has(word));
  const ofCompany = unique(companyTokens.filter(isTelling));
  const ofName = unique(nameTokens.filter((word) => isTelling(word) || TOPICS.has(word)));
  const topics = ofName.filter((word) => TOPICS.has(word));
  const own = ofName.filter((word) => !TOPICS.has(word));
  const shared = ofName.filter((word) => ofCompany.includes(word)); // "Disney" in "Disney Plus" by "The Walt Disney Company"

  const known = companyTokens.some((word) => !SMALL.has(word) && !VAGUE.has(word)) || companyTokens.length > 1;
  const names: Name[] = [];
  if (known) names.push({ telling: ofCompany, asOne: companyTokens.join('') });
  if (shared.length) names.push({ telling: shared, asOne: '' });
  // A name of its own, such as "World of Warcraft", is enough by itself. The rest of a name after its company is not: "Amazon Music"
  else if (own.length > 1 || (own.length && !known)) names.push({ telling: own, asOne: own.length > 1 ? own.join('') : '' });

  const subject = topicsIn(topics);
  const isAbout = (text: Text) => [...topicsIn(text.words)].some((topic) => subject.has(topic));

  const isSender = (sender: string) => {
    const text = read(sender);
    const telling = [...text.words].filter(isTelling);
    // "Telekom" for "Deutsche Telekom Technischer Service"
    return names.some((n) => has(text, n)) || (telling.length > 0 && telling.every((word) => ofCompany.includes(word)));
  };
  const score = (title: string, sender: string | null) => {
    const text = read(title);
    const fits = (sender && isSender(sender) ? 4 : 0) + (names.some((n) => has(text, n)) ? 2 : 0);
    const topical = isAbout(text) || Boolean(!known && sender && isAbout(read(sender)));
    if (fits) return fits + Number(topical || own.some((word) => text.words.has(word)));
    // The topic alone is enough if the company is not known, here or there
    return Number(topical && !own.length && (!known || !sender));
  };

  /** The longest part of a word that is written the same everywhere. */
  const stable = (word: string) => word.toLowerCase().split(/[^a-z0-9]+|[aou]e|ss/).sort((a, b) => b.length - a.length)[0] ?? '';
  const written = (text: string, word: string) => text.split(/[^\p{L}\p{N}]+/u).find((w) => tokensOf(w)[0] === word) ?? word;
  const asked = [
    ...names.map((n) => n.telling.map((word) => stable(written(`${company} ${name}`, word))).sort((a, b) => b.length - a.length)[0] ?? company.trim()),
    ...(own.length ? [] : topics.map((word) => stable(written(name, word)))),
  ];
  return { ask: unique(asked.filter((part) => part.length > 1)), isSender, score };
}
