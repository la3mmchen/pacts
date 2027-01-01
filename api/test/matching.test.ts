import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matcher } from '../src/matching.ts';

const fits = (company: string, name: string, title: string, sender: string | null = null, people: string[] = []) => matcher(company, name, people).score(title, sender) > 0;

test('the sender is the company, however it is written', () => {
  for (const [company, sender] of [
    ['E.ON', 'EON Energie Deutschland GmbH'], ['1&1', '1und1 Telecom GmbH'], ['o2', 'O2'], ['ING', 'ING-DiBa AG'], ['Lindner & Partner', 'Lindner und Partner Hausverwaltung'],
    ['Württembergische', 'Wuerttembergische Versicherung AG'], ['RheinEnergie', 'Rhein Energie AG'], ['FitWerk', 'Fit-Werk'], ['Deutsche Telekom AG', 'Telekom'], ['Deutsche Bank', 'Deutsche Bank AG'],
    ['The Walt Disney Company', 'Walt Disney'],
  ]) assert.ok(fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
  for (const [company, sender] of [
    ['ING', 'Ringfoto'], ['Deutsche Bank', 'Deutsche Bahn AG'], ['Stadtwerke München', 'Stadt München'], ['E.ON', 'Neon Bar'], ['1&1', 'Rechnung 1'], ['Sky', 'Skyline Hausverwaltung'], ['Alba GmbH', 'Kontor GmbH'],
  ]) assert.ok(!fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
});

test('short names count as a whole, and the words beside them fit many companies', () => {
  for (const [company, sender] of [
    ['E.ON Energie', 'EON'], ['1&1 Internet', '1und1'], ['1&1 Telecom GmbH', '1&1'], ['VW Leasing', 'Volkswagen Leasing GmbH'], ['R+V Versicherung', 'R+V'], ['R+V Versicherung', 'R+V Allgemeine Versicherung AG'],
    ['O2 Germany', 'O2'], ['O2 GmbH & Co. OHG', 'O2'], ['HP Deutschland', 'HP'], ['DA Direkt', 'DA Direkt Versicherung AG'], ['Dr. Klein', 'Dr. Klein Privatkunden AG'], ['MVV Energie', 'MVV'], ['Deutsche Bank AG', 'Deutsche Bank'],
  ]) assert.ok(fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
  for (const [company, sender] of [
    ['E.ON Energie', 'MVV Energie AG'], ['MVV Energie', 'E.ON Energie Deutschland GmbH'], ['1&1 Internet', 'Vodafone Internet'], ['VW Leasing', 'Sixt Leasing SE'], ['M-net', 'GMX.net'], ['O2 Germany', 'CO2 Ausgleich'],
    ['TK Krankenkasse', 'AOK Krankenkasse'], ['Gothaer Allgemeine Versicherung AG', 'R+V Allgemeine Versicherung AG'], ['Hannoversche Leben', 'Allianz Lebensversicherungs-AG'], ['Dr. Klein', 'Praxis Dr. med. Klein'],
  ]) assert.ok(!fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
});

test('abbreviations are the same company', () => {
  for (const [a, b] of [
    ['TK', 'Techniker Krankenkasse'], ['TK', 'Die Techniker'], ['DKB', 'Deutsche Kreditbank AG'], ['ADAC', 'Allgemeiner Deutscher Automobil-Club e.V.'], ['DB Fernverkehr AG', 'Deutsche Bahn'], ['SWM', 'Stadtwerke München'],
    ['VB Kraichgau', 'Volksbank Kraichgau'], ['Amex', 'American Express'], ['BVG', 'Berliner Verkehrsbetriebe'],
  ]) for (const [company, sender] of [[a, b], [b, a]]) assert.ok(fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
  for (const [company, sender] of [['DKB', 'Deutsche Bank'], ['Deutsche Bank', 'DB Fernverkehr'], ['TK', 'Telekom Techniker Service'], ['DIE ZEIT', 'Zeit für Brot'], ['Volksbank Kraichgau', 'Volksbank Stuttgart']]) assert.ok(!fits(company, 'Something', 'Rechnung', sender), `${company} <- ${sender}`);
  assert.deepEqual(matcher('Techniker Krankenkasse', '').ask, ['techniker', 'tk']); // titles have one or the other
});

test('words with a common ending are about the word before it', () => {
  for (const [company, name, title] of [['Vattenfall', 'Stromvertrag', 'Stromrechnung 2026'], ['', 'Gas', 'Gasrechnung 2026'], ['', 'Kita', 'Kitagebühren'], ['Fraenk', 'Handyvertrag', 'Handyrechnung Mai']]) assert.ok(fits(company, name, title), `${name} <- ${title}`);
  for (const [name, title] of [['Gas', 'Gasse 5'], ['Auto', 'Automatik'], ['Reise-Krankenversicherung', 'Neue Preise ab 2026']]) assert.ok(!fits('', name, title), `${name} <- ${title}`);
});

test('a name counts as a whole', () => {
  assert.ok(!fits('', 'Hall-of-Game subscription', 'Jahreskontoauszug', 'BSH Bausparkasse Schwäbisch-Hall'));
  assert.ok(fits('', 'Hall-of-Game subscription', 'Rechnung', 'Hall of Game Ltd'));
  assert.ok(fits('Blizzard', 'World of Warcraft', 'Invoice World of Warcraft'));
  assert.ok(!fits('Blizzard', 'World of Warcraft', 'Quittung', 'World of Pizza'));
  assert.ok(!fits('Amazon', 'Amazon Music', 'Music lessons'));
  assert.ok(fits('The Walt Disney Company', 'Disney Plus', 'Rechnung Disney+ April'));
  assert.ok(!fits('Disney', 'Disney Plus', 'Privathaftpflicht Plus'));
});

test('a thing has several names, and the longest one counts', () => {
  const score = (name: string, title: string) => matcher('Telekom', name).score(title, 'Telekom Deutschland GmbH');
  assert.ok(score('Handy Mia', 'Mobilfunk-Rechnung') > score('Internet', 'Mobilfunk-Rechnung'));
  assert.ok(score('Visa', 'Kreditkartenabrechnung') > score('Baufinanzierung', 'Kreditkartenabrechnung')); // not a loan
  assert.ok(fits('', 'GEZ', 'Zahlung der Rundfunkbeiträge', 'ARD ZDF Deutschlandradio Beitragsservice'));
  assert.ok(fits('', 'Block-Werk', 'Rechnung', 'Blockwerk Boulderzentrum GmbH'));
});

test('what a contract is about only helps while the company is not known', () => {
  assert.ok(fits('', 'Gas heating', 'Gas invoice', 'Some Supplier'));
  assert.ok(fits('', 'Haftpflicht', 'Privathaftpflicht 2026')); // also inside a longer word
  assert.ok(fits('Alba', 'Strom', 'Stromabrechnung')); // no sender, so it could be
  assert.ok(!fits('Alba', 'Strom', 'Stromabrechnung', 'Kontor Energy'));
  assert.ok(!fits('', 'Handy Alex', 'Zeugnis Alex', null, ['Alex']));
  for (const name of ['', 'AG', 'Versicherung', 'Premium']) assert.deepEqual(matcher('', name).ask, []);
});

test('asks for parts of words that are the same in every spelling', () => {
  assert.deepEqual(matcher('Württembergische', 'Wohngebäude').ask, ['rttembergische', 'wohngeb']);
  assert.deepEqual(matcher('1&1', 'DSL').ask, ['1&1', 'dsl']);
  for (const company of ['Deutsche Bank', 'Deutsche Bank AG']) assert.deepEqual(matcher(company, 'Service').ask, ['deutsche bank']);
  assert.deepEqual(matcher('O2 GmbH & Co. OHG', 'Handyvertrag').ask, ['o2', 'handy']);
});
