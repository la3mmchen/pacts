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
  assert.deepEqual(matcher('Deutsche Bank', 'Service').ask, ['Deutsche Bank']);
});
