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
  europe europa group gruppe company holding international online digital hausverwaltung verwaltung immobilien card karte jahreskarte account konto allgemeine leben`);
// What contracts are about, one thing per line with its other names. They fit a document of any company, so they only count as long as the company is not known.
const TOPICS = new Map(`strom electricity power
  gas heizung heating wärme fernwärme
  energie energy
  wasser abwasser trinkwasser water
  internet dsl glasfaser wlan festnetz telefon telecom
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
  gehalt gehaltsabrechnung lohn lohnabrechnung lohnsteuerbescheinigung entgeltabrechnung salary payslip job arbeitsvertrag anstellung employment`.split('\n').flatMap((line, i) => tokensOf(line).map((word) => [word, i] as const)));

/** "Stromvertrag" and "Gasrechnung" are about the word before the ending. "Gasse" is not about gas. */
const ENDING = new RegExp(`(?<=...)(${[...setOf('vertrag versicherung tarif abo rechnung abrechnung gebühren beitrag steuer police')].join('|')})$`);
const topicOf = (word: string) => (TOPICS.has(word) ? word : word.replace(ENDING, ''));

// Companies that are often written short, one per line. In quotes: only if that is the whole name, as it can mean something else.
const SAME = `tk, techniker krankenkasse, "techniker", "die techniker"
  dkb, deutsche kreditbank
  sdk, süddeutsche krankenversicherung
  kfw, kreditanstalt für wiederaufbau
  lbs, landesbausparkasse
  vb, volksbank
  spk, sparkasse, stadtsparkasse, kreissparkasse
  amex, american express
  barclays, barclaycard
  drv, deutsche rentenversicherung
  adac, allgemeiner deutscher automobil club
  dav, deutscher alpenverein
  db, deutsche bahn
  bvg, berliner verkehrsbetriebe
  hvv, hamburger verkehrsverbund
  swm, stadtwerke münchen
  enbw, energie baden württemberg
  vw, volkswagen
  o2, telefonica
  sz, süddeutsche zeitung
  faz, frankfurter allgemeine zeitung, frankfurter allgemeine
  zeitverlag, die zeit, "zeit"`.split('\n').map((line) => line.split(',').map((text) => ({ phrase: tokensOf(text).join(' '), whole: text.includes('"') })));
const ALIASES = SAME.flatMap((names) => names.map((n) => ({ ...n, short: names[0].phrase, full: names[1].phrase.replaceAll(' ', '') }))).sort((a, b) => b.phrase.length - a.phrase.length);
/** The words, with one spelling for companies that have two: "TK" and "Techniker Krankenkasse". */
function unify(tokens: string[]): { tokens: string[]; short?: string } {
  const text = tokens.join(' ');
  const whole = ALIASES.find(({ phrase }) => phrase === text);
  if (whole) return { tokens: [whole.full], short: whole.short };
  let result = ` ${text} `;
  let short: string | undefined;
  for (const alias of ALIASES) {
    if (alias.whole || !result.includes(` ${alias.phrase} `)) continue;
    result = result.replaceAll(` ${alias.phrase} `, ` ${alias.full} `);
    short ??= alias.short;
  }
  return { tokens: result.split(' ').filter(Boolean), short };
}

const says = (word: string) => !LEGAL.has(word) && !SMALL.has(word) && !VAGUE.has(word);
const isTelling = (word: string) => word.length > 2 && says(word);
const unique = (words: string[]) => [...new Set(words)];

interface Text {
  tokens: string[]; // with one spelling for companies that have two
  words: Set<string>;
  joined: Set<string>; // neighbours written as one: "Rhein Energie" is "RheinEnergie", and "E.ON" is "EON"
}
function read(text: string): Text {
  const written = tokensOf(text);
  const { tokens } = unify(written.filter((word) => !LEGAL.has(word)));
  const joined = new Set<string>();
  for (let from = 0; from < written.length; from++) for (let to = from + 1; to <= Math.min(written.length, from + 5); to++) joined.add(written.slice(from, to).join(''));
  return { tokens, words: new Set([...written, ...tokens]), joined };
}

/** A name that has to be there as a whole: every word that tells something, or all of it written as one. */
interface Name {
  telling: string[];
  asOne: string;
}
const has = ({ words, joined }: Text, { telling, asOne }: Name) => (asOne.length > 1 && joined.has(asOne)) || (telling.length > 0 && telling.every((word) => words.has(word)));
/** What a text is about, also inside longer words: "Ökostrom". The longest name counts, so "Kreditkartenabrechnung" is not about a loan. */
const topicsIn = (words: Iterable<string>) =>
  new Set([...words].flatMap((word) => {
    const inside = (topic: string) => topic.length > 4 && (word.startsWith(topic) || (word.endsWith(topic) && topic !== 'reise')); // "Preise"
    const named = [...TOPICS.keys()].filter((topic) => topicOf(word) === topic || inside(topic));
    return named.length ? [TOPICS.get(named.reduce((a, b) => (b.length > a.length ? b : a)))!] : [];
  }));

/** What tells a company from others. A short name such as "E.ON" or "1&1" only counts as a whole, as "Energie" or "Internet" fits many. */
function companyOf(company: string) {
  const { tokens, short } = unify(tokensOf(company).filter((word) => !LEGAL.has(word)));
  const isBrand = (word: string) => says(word) && !TOPICS.has(word);
  const brand = tokens.slice(tokens.findIndex(isBrand), tokens.findLastIndex(isBrand) + 1);
  const asWhole = !brand.length || brand.some((word) => word.length < 3 && isBrand(word)); // also "Deutsche Bank", where no word tells anything
  const parts = company.trim().split(/\s+/);
  const counts = (part: string) => tokensOf(part).some(brand.length ? isBrand : (word) => !LEGAL.has(word));
  return {
    known: tokens.some(says) || tokens.length > 1,
    name: { telling: asWhole ? [] : unique(tokens.filter(isTelling)), asOne: (asWhole && brand.length ? brand : tokens).join('') },
    tokens, short,
    written: parts.slice(parts.findIndex(counts), parts.findLastIndex(counts) + 1).join(' '), // without "GmbH & Co. KG"
  };
}

export interface Matcher {
  /** Parts of words to ask for in titles. Without umlauts, which databases and people write differently. */
  ask: string[];
  /** Whether a sender is the company, or carries the name of the contract. */
  isSender: (sender: string) => boolean;
  /** 0: does not belong to the contract. More is better. */
  score: (title: string, sender: string | null) => number;
  /** Whether the name says what the contract is about. "MagentaMobil M" does not. */
  hasTopic: boolean;
}

/** `people`: the names of a household say nothing about a document. */
export function matcher(company: string, name: string, people: string[] = []): Matcher {
  const ignored = new Set(people.flatMap(tokensOf));
  const { known, name: ofCompany, tokens: companyTokens, short, written: companyText } = companyOf(company);
  const nameTokens = tokensOf(name).filter((word) => !ignored.has(word)).map((word) => (TOPICS.has(topicOf(word)) ? topicOf(word) : word));
  const ofName = unique(nameTokens.filter((word) => isTelling(word) || TOPICS.has(word)));
  const topics = ofName.filter((word) => TOPICS.has(word));
  const own = ofName.filter((word) => !TOPICS.has(word));
  const shared = own.filter((word) => ofCompany.telling.includes(word)); // "Disney" in "Disney Plus" by "The Walt Disney Company"

  const names: Name[] = [];
  if (known) names.push(ofCompany);
  if (shared.length) names.push({ telling: shared, asOne: '' });
  // A name of its own, such as "World of Warcraft", is enough by itself. The rest of a name after its company is not: "Amazon Music"
  else if (own.length > 1 || (own.length && !known)) names.push({ telling: own, asOne: own.length > 1 ? own.join('') : '' });

  const subject = topicsIn(topics);
  const isAbout = (text: Text) => [...topicsIn(text.words)].some((topic) => subject.has(topic));

  const isSender = (sender: string) => {
    const text = read(sender);
    const telling = text.tokens.filter(isTelling);
    // "Telekom" for "Deutsche Telekom Technischer Service"
    return names.some((n) => has(text, n)) || (telling.some((word) => !TOPICS.has(word)) && telling.every((word) => companyTokens.includes(word)));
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
  const askFor = (text: string, word: string) => {
    const written = text.split(/[^\p{L}\p{N}]+/u).find((w) => tokensOf(w)[0] === word);
    const longer = written ? undefined : text.split(/[^\p{L}\p{N}]+/u).find((w) => topicOf(tokensOf(w)[0] ?? '') === word); // "Stromvertrag" for "strom"
    return longer ? stable(longer).replace(ENDING, '') : stable(written ?? word);
  };
  const longest = (text: string, words: string[]) => words.map((word) => askFor(text, word)).sort((a, b) => b.length - a.length)[0];
  const asked = [
    ...(!known ? [] : short ? [companyText, short] : [longest(company, ofCompany.telling) ?? companyText]),
    ...names.filter((n) => n !== ofCompany).map((n) => longest(name, n.telling)),
    ...(own.length ? [] : topics.map((word) => askFor(name, word))),
  ];
  return { ask: unique(asked.map((part) => part.toLowerCase())).filter((part) => part.length > 1), isSender, score, hasTopic: subject.size > 0 };
}
