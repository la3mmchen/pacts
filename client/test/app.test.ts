// Clicks through the real app: the built client in a simulated page (jsdom), against the real API with its own data in memory.
// Needs the packages of ../api as well ("task install").
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
// @ts-expect-error jsdom comes without types
import { JSDOM } from 'jsdom';
import { build } from 'vite';
import { createApp } from '../../api/src/app.ts';
import { openDb } from '../../api/src/db.ts';
import { createPaperless } from '../../api/src/paperless.ts';
import { DEMO_PASSWORD, seed } from '../../api/src/seed.ts';

const TODAY = '2027-03-02';
const db = openDb(null);
const errors: string[] = [];
const windows: any[] = [];
let code = '';
let base = '';
// Stands in for Paperless-ngx and knows two documents, and many of one sender.
const LETTERS = Array.from({ length: 40 }, (_, i) => ({ id: 100 + i, title: `Letter ${i + 1}`, created: `2026-${i < 20 ? '01' : '02'}-${String((i % 20) + 1).padStart(2, '0')}`, correspondent: 50, document_type: null }));
const TAGS: { id: number; name: string; documents: number[] }[] = [];
const paperless = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url!, 'http://x');
  const documents = [{ id: 7, title: 'Gas contract', created: '2024-05-01', correspondent: null, document_type: 3 }, { id: 8, title: 'Gas invoice', created: '2026-01-31', correspondent: null, document_type: null }];
  const sender = Number(searchParams.get('correspondent__id__in'));
  const without = searchParams.get('correspondent__id__none') === '50';
  if (pathname === '/api/documents/' && !without) documents.push(...(LETTERS as any[]));
  const wanted = searchParams.get('id__in')?.split(',').map(Number);
  const words = (searchParams.get('title__icontains') ?? searchParams.get('query') ?? '').replaceAll('*', '').split(' ');
  const tag = searchParams.get('tags__id__all');
  const exactly = searchParams.get('name__iexact')?.toLowerCase();
  const results = pathname === '/api/tags/' ? TAGS.filter((x) => (!wanted || wanted.includes(x.id)) && (!exactly || x.name.toLowerCase() === exactly) && x.name.toLowerCase().includes(searchParams.get('name__icontains')?.toLowerCase() ?? '')) : pathname === '/api/document_types/' ? [{ id: 3, name: 'Contract' }] : pathname === '/api/correspondents/' ? [{ id: 50, name: 'Pfotenschutz AG' }].filter((s) => s.name.toLowerCase().includes(searchParams.get('name__icontains') ?? '')) : pathname !== '/api/documents/' ? []
    : documents.filter((d) => (!wanted || wanted.includes(d.id)) && (!sender || d.correspondent === sender) && (!tag || TAGS.find((x) => x.id === Number(tag))?.documents.includes(d.id)) && words.every((word) => d.title.toLowerCase().includes(word)));
  res.setHeader('content-type', 'application/json').end(JSON.stringify({ next: null, count: results.length, results: results.sort((a, b) => ('created' in a && 'created' in b ? b.created.localeCompare(a.created) : 0)) }));
});
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

before(async () => {
  await seed(db, TODAY);
  await new Promise<void>((resolve) => paperless.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(paperless.address() as AddressInfo).port}`;
  server = createApp(db, { today: () => TODAY, paperless: createPaperless({ url, publicUrl: 'https://docs.example.com', token: 'x' }) }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const result: any = await build({
    root: new URL('..', import.meta.url).pathname, logLevel: 'error',
    build: { write: false, minify: false, rollupOptions: { output: { format: 'iife' } } },
  });
  code = result.output.find((file: any) => file.type === 'chunk').code;
});
after(() => {
  for (const w of windows) w.close();
  server.close();
  paperless.close();
  paperless.closeAllConnections();
  server.closeAllConnections();
});

/** How long a contract runs, in words, and what can be done about it. */
const termOf = ({ d }: ReturnType<typeof open>) => [...d.querySelectorAll('.term :is(h2, h2 + p, .actions button)')].map((x: any) => x.textContent).join(' | ');

/** Opens the app like a browser with its own cookies. */
function open(path = '/', language = 'en') {
  const w = new JSDOM('<div id="root"></div>', { url: base + path, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  windows.push(w);
  let cookie = '';
  w.fetch = async (url: string, options: RequestInit = {}) => {
    const res = await fetch(base + url, { ...options, headers: { ...(options.headers as Record<string, string>), cookie, origin: base } });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return res;
  };
  // Not part of jsdom
  w.scrollTo = (_x: number, y: number) => { w.scrollY = y; };
  w.HTMLDialogElement.prototype.showModal ??= function (this: any) { this.open = true; };
  w.HTMLDialogElement.prototype.close ??= function (this: any) { this.open = false; };
  w.console.error = (...args: unknown[]) => errors.push(args.join(' '));
  w.localStorage.setItem('pacts-language', language);
  w.eval(code);

  const d = w.document;
  const text = () => (d.querySelector('main')?.textContent ?? '') + [...d.querySelectorAll('main textarea')].map((t: any) => t.value).join('');
  /** Waits until something is true, for up to three seconds. */
  const until = async (check: () => unknown, what: string) => {
    for (const end = Date.now() + 3000; Date.now() < end; await new Promise((r) => setTimeout(r, 10))) if (check()) return;
    assert.fail(`${what}. The page says: ${text().slice(0, 300)}`);
  };
  const find = (label: string, inside: string) => [...d.querySelectorAll(`${inside} :is(button, a, summary)`)].find((e: any) => e.textContent.trim().startsWith(label) && !e.disabled) as any;
  return {
    d,
    until,
    see: (words: string) => until(() => text().includes(words), `Expected to see “${words}”`),
    click: async (label: string, inside = 'main') => {
      await until(() => find(label, inside), `Expected a button “${label}”`);
      find(label, inside).click();
    },
    nav: (label: string) => find(label, '.top-links').click(),
    /** Something in the menu that covers the page. */
    menu: async (label: string) => {
      d.querySelector('.account').click();
      await until(() => d.querySelector('.menu').open, 'Expected the name to open the menu');
      find(label, '.menu').click();
      await until(() => !d.querySelector('.menu')?.open, 'Expected the menu to close');
    },
    /** The bookmark at the top of a contract. */
    bookmark: async () => {
      await until(() => d.querySelector('.head .mark'), 'Expected a bookmark');
      d.querySelector('.head .mark').click();
    },
    type: async (label: string, value: string) => {
      const field = () => d.getElementById([...d.querySelectorAll('label')].find((l: any) => l.textContent === label)?.htmlFor);
      await until(field, `Expected a field “${label}”`);
      const el = field();
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
      el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    },
    stop: async (key: string) => {
      const el = () => d.querySelector(`[data-key="${key}"]`);
      await until(el, `Expected “${key}” on the line`);
      el().click();
    },
    stops: () => [...d.querySelectorAll('.stop b')].map((b: any) => b.textContent),
  };
}

async function signedIn(greeting = 'Keep it?') {
  const page = open();
  await page.type('Username', 'lena');
  await page.type('Password', DEMO_PASSWORD);
  await page.click('Sign in');
  await page.see(greeting);
  return page;
}

/** What the blue half of a page before signing in is called, and the fields and the language in the white one. */
const halves = ({ d }: ReturnType<typeof open>) => [d.querySelector('.door-front h1')?.textContent, [...d.querySelectorAll('.door-form label')].map((l: any) => l.textContent), d.querySelector('.door-form > .link')?.textContent];

test('signing in and out', async () => {
  const page = open();
  await page.type('Username', 'lena');
  assert.equal(page.d.querySelector('main blockquote')?.textContent, 'that was a problem for future-me. now I am future me.');
  assert.deepEqual(halves(page), ['Pacts', ['Username', 'Password'], 'Deutsch']);
  await page.type('Password', 'wrong');
  await page.click('Sign in');
  await page.see('Wrong username or password');
  await page.type('Password', DEMO_PASSWORD);
  await page.click('Sign in');
  await page.see('Mobile plan. Keep it?');
  assert.equal(Boolean(page.d.querySelector('main .panel')), false); // one question at a time
  assert.equal(page.d.querySelector('.top-links + .top-quote + .finder')?.previousSibling.textContent, 'that was a problem for future-me. now I am future me.'); // between the pages and the search
  assert.equal(Boolean(page.d.querySelector('main blockquote')), false); // the start page is free of it
  await page.menu('Sign out');
  await page.see('quiet until one needs you');
});

test('few things in the bar, the rest behind the name', async () => {
  const page = await signedIn();
  const w = page.d.defaultView;
  const texts = (inside: string) => [...page.d.querySelectorAll(`${inside} :is(a, button)`)].map((x: any) => x.textContent);
  assert.deepEqual(texts('.top'), ['Pacts', 'Now', 'Now', 'Contracts', 'Overview', '+ Add', '', '', 'Lena', 'Menu']);
  assert.deepEqual([...page.d.querySelectorAll('.top .narrow-only')].map((x: any) => x.textContent), ['Now', 'Menu']); // all a phone shows, with the search
  assert.deepEqual(texts('.menu'), ['Close', 'Now', 'Contracts', 'Overview', '+ Add', 'Household', 'Change password', 'Deutsch', 'Sign out']);

  // The name and "Menu" open the same one
  const menu = page.d.querySelector('.menu');
  for (const button of page.d.querySelectorAll('.account, .top button.narrow-only')) {
    button.click();
    assert.equal(menu.open, true);
    await page.click('Close', '.menu');
    assert.equal(menu.open, false);
  }

  const button = page.d.querySelector('.lately > button');
  const list = () => page.d.querySelector('.lately .pop-list');
  const shows = (open: boolean) => page.until(() => Boolean(list()) === open && button.getAttribute('aria-expanded') === String(open), `Expected the list to be ${open ? 'open' : 'closed'}`);
  button.click();
  await shows(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  page.d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); // wherever the focus is
  await shows(false);
  assert.equal(page.d.activeElement, button);
  for (const leave of [() => page.d.querySelector('main').dispatchEvent(new w.Event('pointerdown', { bubbles: true })), () => page.d.querySelector('.finder input').focus()]) {
    button.click();
    await shows(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    leave();
    await shows(false);
  }
  await page.menu('Household');
  await page.see('Add someone or something');
  button.click();
  await shows(true);
  w.history.back();
  await page.see('Keep it?');
  await shows(false);
  await page.click('What’s ahead'); // no longer in the bar, but always on the start page
  await page.see('Choose what asks you first');
});

test('zooming from years to months to dates and back', async () => {
  const page = await signedIn();
  assert.deepEqual(page.stops(), ['Today', '2027', '2028', '2031', '2037', '2045', '2046', '2056', '2058']);
  await page.stop('2027');
  await page.until(() => page.stops().length === 10, 'Expected March to December');
  await page.stop('2027-03');
  await page.until(() => page.stops().join() === '14 March,28 March', 'Expected the two dates in March');
  await page.click('28 March');
  await page.see('Climbing gym. Keep it?');
  await page.click('Zoom out');
  await page.until(() => page.stops().length === 10, 'Expected one level back');
  await page.click('Zoom out');
  await page.stop('2045');
  await page.see('Paid off in 2045.');
});

test('a busy year leads to a list for each month', async () => {
  const page = await signedIn();
  await page.stop('2027');
  await page.see('Pick one on the line.');
  const months = [...page.d.querySelectorAll('.stop button')].map((b: any) => [b.dataset.key, b.getAttribute('aria-label')]);
  const [key, label] = months.find(([, text]) => /dates$/.test(text) && !text.startsWith('March'))!;
  await page.stop(key);
  await page.see(`${label.split(':')[0]}.`);
  assert.equal(page.d.querySelectorAll('.say .rows a[href^="/contracts/"]').length, page.stops().length);
});

test('answering questions, with undo and a letter', async () => {
  const page = await signedIn();
  await page.click('Keep it');
  await page.see('Climbing gym. Keep it?');
  await page.click('Undo');
  await page.see('Mobile plan. Keep it?');
  await page.click('Cancel it');
  await page.see('FW-204418'); // the number is in the letter
  await page.click('I’ve sent it');
  await page.see('Climbing gym. Keep it?');
  await page.click('Ask me next week');
  await page.see('Nothing to do.');
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM contracts WHERE status = 'active'").get() as any;
  const { sum } = db.prepare("SELECT SUM(CASE frequency WHEN 'yearly' THEN amount / 12 ELSE amount END) AS sum FROM contracts WHERE status = 'active' AND kind <> 'income'").get() as any;
  await page.see(`You have ${n} contracts. €${Math.round(sum).toLocaleString('en-GB')} a month goes out, €2,450 comes in.`);
  await page.see('After that');
  page.nav('Contracts');
  await page.see('Cancelled');
});

test('a monthly payment that does not fit the usage', async (t) => {
  const { id, home } = db.prepare("SELECT id, home FROM contracts WHERE name = 'Electricity'").get() as { id: number; home: string };
  t.after(() => db.prepare('UPDATE contracts SET home = ? WHERE id = ?').run(home, id));
  const page = await signedIn('Nothing to do.');
  page.nav('Contracts');
  await page.click('Electricity');
  await page.see('At your usage this contract costs about €91 a month. You pay €84, so expect a back-payment of about €78 at the end of the year.');
  assert.ok(page.d.querySelector('.costs.low h2 svg'));
  assert.deepEqual([...page.d.querySelectorAll('.stat')].map((x: any) => x.textContent), ['You pay€84.00 a month', 'It really costsabout €91 a month', 'Back-paymentabout €78 at the end of the year']);
  assert.equal(page.d.querySelector('.split-text').textContent, '€84 covered €7 short each month');
  await page.see('2,900 kWh a year × 32.5 ct, plus €12.00 base price a month, comes to about €1,086 a year.');

  // The letter is only prepared, for people to send themselves
  await page.click('Ask Nordlicht to raise it to €91');
  await page.until(() => /^Abschlag: Electricity[\s\S]*von 84,00\s€ auf 91,00\s€[\s\S]*2\.900 kWh[\s\S]*Lena$/m.test(page.d.querySelector('.costs textarea')?.value), 'Expected a letter');

  await page.click('Update my usage');
  await page.type('Usage a year in kWh', 'a lot');
  await page.click('Save', '.costs form');
  await page.see('Usage');
  assert.ok(page.d.querySelector('.costs [role="alert"]'));
  await page.type('Usage a year in kWh', '2.650');
  await page.click('Save', '.costs form');
  await page.see('Your 2,650 kWh a year cost about €84 a month, so your payments fit.');
  assert.deepEqual(JSON.parse((db.prepare('SELECT home FROM contracts WHERE id = ?').get(id) as any).home), { ...JSON.parse(home), usage: 2650 }); // and the rest stays
  db.prepare('UPDATE contracts SET home = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(home), usage: 2000 }), id);
  page.d.dispatchEvent(new page.d.defaultView.Event('visibilitychange'));
  await page.see('Your monthly payment is too high');
  await page.see('Ask Nordlicht to lower it to €66');
  assert.equal(page.d.querySelector('.costs.low'), null); // money back is no reason to worry
});

test('getting tired of a contract that just runs', async () => {
  const page = await signedIn('Nothing to do.');
  await page.click('Tired of something?');
  await page.see('The top five cost €345 of these €480 a month.');
  await page.click('Streaming');
  const row = [...page.d.querySelectorAll('main details')].find((e: any) => e.textContent.startsWith('Streaming')) as any;
  row.querySelector('.tired button').click();
  await page.see('Send your letter.');
  page.nav('Contracts');
  await page.click('Tired of something?');
  await page.see('The top five cost €345 of these €465 a month.');
  assert.equal([...page.d.querySelectorAll('main summary')].some((e: any) => e.textContent.startsWith('Streaming')), false); // on its way out already
  page.nav('Contracts');
  await page.click('Streaming');
  await page.click('Keep it after all');
  await page.see('Cancel any time');
});

test('what someone is keeping is not up for cancelling', async () => {
  db.prepare("UPDATE contracts SET amount = 0 WHERE name = 'Joint account'").run();
  const page = await signedIn('Nothing to do.');
  await page.click('Tired of something?');
  await page.see('No cost entered');
  const row = (name: string) => [...page.d.querySelectorAll('main details')].find((e: any) => e.querySelector('summary').textContent.startsWith(name)) as any;
  const keep = (name: string) => [...row(name).querySelectorAll('.tired button')].find((b: any) => b.textContent === 'I’m keeping this').click();
  keep('Gas heating'); // has a date to cancel by
  await page.see('Not listed: one contract you’re keeping.');
  assert.equal(row('Gas heating'), undefined);
  await page.until(() => page.d.activeElement.tagName === 'SUMMARY', 'Expected the focus on the next row');
  assert.equal([...row('Electricity').querySelectorAll('.tired button')].length, 1); // set to ask first, so keeping it is not offered
  keep('Transit pass');
  await page.see('Not listed: two contracts you’re keeping.');

  await page.click('Gas heating');
  await page.see('You’re keeping this. It just runs.');
  const choices = () => [...page.d.querySelectorAll('.term .actions button')].map((b: any) => b.textContent);
  assert.deepEqual(choices(), ['Not sure I’m keeping this', 'Cancel contract…']);
  page.nav('Now');
  await page.click('What’s ahead');
  await page.click('Choose what asks you first');
  await page.see('You’re keeping two more contracts');
  await page.click('Gas heating');
  await page.click('Not sure I’m keeping this');
  await page.until(() => choices().join() === 'Remind me on 2 September,Keep it, no reminder,Cancel contract…', 'Expected both to choose from again');
  db.prepare("UPDATE contracts SET keep = 0").run();
  db.prepare("UPDATE contracts SET amount = 4.9 WHERE name = 'Joint account'").run();
});

test('asking before a contract renews is a choice beside keeping it', async (t) => {
  const { id, terms, remind } = db.prepare("SELECT id, terms, remind FROM contracts WHERE name = 'Gas heating'").get() as { id: number; terms: string; remind: number };
  const set = db.prepare('UPDATE contracts SET terms = ?, remind = ?, keep = 0 WHERE id = ?');
  t.after(() => set.run(terms, remind, id));
  const term = (termEnd: string) => JSON.stringify({ termEnd, noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 });
  set.run(term('2027-09-02'), 0, id);
  const page = await signedIn('Nothing to do.');
  page.nav('Contracts');
  await page.click('Gas heating');
  const shows = (expected: string) => page.until(() => termOf(page) === expected, `Expected “${expected}” instead of “${termOf(page)}”`);
  const september = 'Renews automatically on 2 September 2027 | ';
  const undecided = `${september}Cancel by 2 August 2027 to stop it. Otherwise it runs for another 12 months. | Remind me on 3 July | Keep it, no reminder | Cancel contract…`; // 30 days before, when Pacts really asks
  await shows(undecided);
  const steps = () => [...page.d.querySelectorAll('.steps li')].map((x: any) => x.textContent);
  assert.deepEqual(steps(), ['Today 2 Mar 2027 Contract is running', 'Cancel by 2 Aug 2027 5 months left, 1 month notice', 'Term ends 2 Sept 2027 Then renews for 12 months']);
  assert.equal(page.d.querySelector('.badge').textContent, 'Active until 2 Sept 2027');
  await page.click('Remind me on 3 July');
  await shows(`${september}Cancel by 2 August 2027 to stop it. Otherwise it runs for another 12 months. Pacts asks you on 3 July. | Don’t remind me | Cancel contract…`);
  await page.click('Don’t remind me');
  await shows(undecided);
  await page.click('Keep it, no reminder');
  await shows(`${september}You’re keeping this. It just runs. | Not sure I’m keeping this | Cancel contract…`);

  // Soon enough for Pacts to ask: the question is at the top, and here is the way to stop it
  set.run(term('2027-04-12'), 1, id);
  page.d.dispatchEvent(new page.d.defaultView.Event('visibilitychange'));
  await page.until(() => page.d.querySelector('.answers'), 'Expected the question');
  assert.deepEqual([page.d.querySelector('.columns > div').firstElementChild.className, page.d.querySelector('.head h1').textContent], ['card asks', 'Gas heating']); // below the name
  const april = 'Renews automatically on 12 April 2027 | Cancel by 12 March 2027 to stop it. Otherwise it runs for another 12 months.';
  await shows(`${april} | Don’t remind me`); // the answers to the question are at the top
  await page.click('Don’t remind me');
  await shows(`${april} | Ask me before it renews | Keep it, no reminder | Cancel contract…`); // the day to ask has passed, so it would ask at once
  assert.equal(page.d.querySelector('.answers'), null);
});

test('contracts without a cost do not count for the top five', async () => {
  db.exec("CREATE TEMP TABLE saved AS SELECT id, amount FROM contracts; UPDATE contracts SET amount = 0 WHERE name NOT IN ('Streaming', 'Transit pass')");
  const page = await signedIn('Nothing to do.');
  db.exec('UPDATE contracts SET amount = (SELECT amount FROM saved WHERE saved.id = contracts.id); DROP TABLE saved');
  await page.click('Tired of something?');
  await page.see('This all just runs, for €');
});

test('the start page asks about one contract with old details at a time', async () => {
  db.prepare("UPDATE contracts SET updated_at = '2026-05-03 10:00:00' WHERE name = 'Transit pass'").run();
  const page = await signedIn('Nothing to do.');
  const asked = () => page.d.querySelector('.now .panel p')?.textContent ?? '';
  await page.until(() => asked() === 'If you have a minute: is everything about Transit pass still right? It was last updated on 3 May 2026.', 'Expected the oldest one');
  await page.click('See the contract');
  await page.see('Last updated 3 May 2026');
  await page.click('All still right');
  await page.until(() => !page.d.querySelector('main').textContent.includes('All still right'), 'Expected it to be settled');
  page.nav('Now');
  await page.until(() => asked().includes('still right?') && !asked().includes('Transit pass'), 'Expected the next one');
});

test('a new price keeps the old one', async () => {
  db.prepare("UPDATE contracts SET created_at = '2020-01-01 00:00:00' WHERE name = 'Fibre internet'").run();
  const page = await signedIn('Nothing to do.');
  page.nav('Contracts');
  await page.click('Streaming');
  await page.see('€15.00 now, €12.99 until January 2026, €9.99 until August 2024.');
  await page.see('So farabout €621 since January 2023');
  page.nav('Contracts');
  await page.click('Fibre internet');
  await page.click('Edit details');
  assert.equal(page.d.querySelector('main').textContent.includes('Earlier amounts'), false);
  await page.type('Cost in €', '44.90');
  await page.click('Save', 'main form');
  await page.see('€44.90 now, €39.90 until March 2027.');
  await page.click('Edit details');
  await page.see('€39.90 a month, until March 2027');
  await page.click('Remove');
  await page.until(() => !page.d.querySelector('main').textContent.includes('Earlier amounts'), 'Expected the old price to be gone');
  const kept = () => (db.prepare("SELECT COUNT(*) AS n FROM prices WHERE contract_id = (SELECT id FROM contracts WHERE name = 'Fibre internet')").get() as any).n;
  assert.equal(kept(), 1); // nothing is final before saving
  await page.type('Cost in €', '39.90');
  await page.click('Save', 'main form');
  await page.see('€39.90 a month');
  assert.equal(kept(), 0); // and the typo is not taken for an old price
});

test('adding a contract and changing it', async () => {
  const page = await signedIn('Nothing to do.');
  await page.click('+ Add', '.top');
  await page.click('Something I use');
  await page.type('Name', 'Magazine');
  await page.click('Next');
  await page.type('Company', 'Blattwerk');
  await page.click('Next');
  await page.type('Cost in €', '12,50');
  await page.click('Next');
  await page.type('When can you cancel?', 'term');
  await page.click('Next');
  await page.see('Please add when the term ends');
  await page.type('When can you cancel?', 'any-time');
  await page.click('Next');
  await page.click('Lena');
  await page.click('Save', 'main form');
  await page.see('That’s it.');
  await page.click('See it');
  await page.see('€12.50 a month');
  await page.click('Edit details');
  await page.type('Cost in €', '1.250');
  await page.click('Save', 'main form');
  await page.see('€1,250.00 a month');
});

test('statements show how far a loan is and what a pension really earns', async () => {
  const page = await signedIn('Nothing to do.');
  page.nav('Contracts');
  await page.click('Car loan');
  await page.see('% paid back, €');
  await page.see('Add what your bank says is left');
  await page.click('Add a statement');
  await page.type('Still to pay in €', '3.500');
  await page.type('Date of the statement', '03.03.2027');
  await page.click('Save', 'main form');
  await page.see('The date can’t be in the future.');
  await page.type('Date of the statement', '1.3.2027');
  await page.click('Save', 'main form');
  await page.see('75% paid back, €3,500 to go.');
  assert.equal(page.d.querySelector('.progress i').style.width, '75%');
  await page.click('Remove');
  await page.click('Tap again to delete for good');
  await page.until(() => !page.d.querySelector('main').textContent.includes('75% paid back'), 'Expected the statement to be gone');

  page.nav('Contracts');
  await page.click('Private pension');
  await page.see('Worth €21,040 in January 2027, €2,920 more than you paid in. That’s 2.4% interest a year since June 2014.');
  assert.equal(page.d.querySelectorAll('.chart circle.worth').length, 3);
  const readout = () => page.d.querySelector('.chart figcaption').textContent;
  assert.match(readout(), /^Today:/);
  await page.click('Add a statement');
  await page.type('Worth in €', '21.100');
  await page.type('Date of the statement', '01/02/2027');
  await page.click('Save', 'main form');
  await page.until(() => page.d.querySelectorAll('.chart circle.worth').length === 4, 'Expected the new statement in the chart');
  assert.match(readout(), /^Today:/); // nobody moved it
  db.prepare("DELETE FROM statements WHERE date = '2027-02-01'").run();
  page.nav('Contracts');
  await page.click('Electricity');
  await page.see('1EMH0042');
  page.nav('Contracts');
  await page.click('Car insurance');
  await page.see('Covers up to €100,000,000. You pay the first €500 yourself.');
});

test('the eye in the bar shows what happened lately', async () => {
  db.exec("UPDATE changes SET at = datetime(at, '-3 days')");
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'Dog insurance'").get() as { id: number };
  db.prepare("INSERT INTO changes (name, user_id, action, at) VALUES ('Old paper', 1, 'deleted', datetime('now', '-2 minutes'))").run();
  const page = await signedIn('Nothing to do.');
  db.prepare("INSERT INTO changes (contract_id, user_id, action, parts, at) VALUES (?, 2, 'changed', '[\"price\"]', datetime('now', '-1 minutes'))").run(id); // meanwhile, by someone else
  const eye = page.d.querySelector('.lately > button');
  const list = () => page.d.querySelector('.lately .pop-list');
  const rows = () => [...page.d.querySelectorAll('.lately .pop-row')].map((r: any) => [[...r.children].map((x: any) => x.textContent).join(' | '), r.getAttribute('href')]);
  assert.equal(eye.getAttribute('aria-label'), 'Lately');
  const w = page.d.defaultView;
  const online = w.fetch;
  w.fetch = () => Promise.reject(new TypeError('offline'));
  eye.click();
  await page.until(() => page.d.querySelector('.error')?.textContent.includes('can’t be reached'), 'Expected to hear that the list may be old');
  eye.click();
  w.fetch = online;
  await page.until(() => !list(), 'Expected the list to close');
  eye.click();
  await page.until(() => !page.d.querySelector('.error'), 'Expected the message to go away');
  await page.until(() => rows()[0]?.[0] === 'Dog insurance | Amount changed · Tom | 1 minute ago', 'Expected what Tom just did');
  assert.deepEqual([rows()[0][1], rows()[1], rows().length], [`/contracts/${id}`, ['Old paper | Deleted · You | 2 minutes ago', null], 6]);
  const titles = [...list().querySelectorAll('h2')].map((h: any) => h.textContent);
  assert.ok(titles.join() === 'Today,Earlier' || titles.join() === 'Earlier', titles.join()); // just after midnight, two minutes ago was yesterday
  list().querySelector('a').click();
  await page.see('Pfotenschutz');
  await page.until(() => !list(), 'Expected the list to close');
  eye.click();
  await page.until(list, 'Expected the list');
  page.nav('Now');
  await page.click('What happened recently', '.choices-row'); // the start page leads there as well
  await page.see('19 contracts added');
  eye.click();
  await page.until(list, 'Expected the list');
  await page.click('More changes', '.lately .pop-list');
  await page.see('19 contracts added');
  await page.click('19 contracts added');
  await page.click('Transit pass');
  await page.see('Regiobahn');
});

test('searching from any page', async () => {
  const page = await signedIn('Nothing to do.');
  const w = page.d.defaultView;
  const input = page.d.querySelector('.finder input');
  const type = (text: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, text);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const press = (key: string) => page.d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const list = () => page.d.querySelector('.found-list');
  await page.until(() => {
    if (page.d.activeElement !== input) press('/'); // the page may need a moment before it listens
    return list()?.textContent.includes('over 50 €');
  }, 'Expected the search to open with a hint');
  type('kontor over 100');
  await page.until(() => list().querySelectorAll('a').length === 2, 'Expected both loans');
  assert.match(list().textContent, /More than €100 a month · two contracts, €1,390\.00 a month/);
  type('regiobhan');
  await page.until(() => list().querySelectorAll('a').length === 1, 'Expected one in spite of the typo');
  press('ArrowDown');
  assert.equal(page.d.activeElement.textContent, 'Transit passRegiobahn€58.00 a month');
  press('ArrowUp');
  assert.equal(page.d.activeElement, input);
  press('Enter');
  await page.see('Transit pass');
  await page.until(() => !list() && input.value === '', 'Expected the search to close');
  assert.notEqual(page.d.activeElement, input); // or the eye stays away on phones
  input.focus();
  type('xyzzy');
  await page.until(() => list()?.textContent.includes('Nothing found'), 'Expected to hear that there is nothing');
  press('Escape');
  await page.until(() => !list(), 'Expected Escape to close it');
});

test('the overview shows where the contracts are', async () => {
  const page = await signedIn('Nothing to do.');
  page.nav('Overview');
  await page.see('Where it goes');
  const bars = () => [...page.d.querySelectorAll('.bars summary')].map((s: any) => [s.querySelector('b').textContent, parseFloat(s.querySelector('i').style.width)]) as [string, number][];
  assert.deepEqual(bars()[0], ['Home', 100]);
  assert.ok(bars().every(([, width], i, all) => !i || width <= all[i - 1][1]));
  await page.type('by', 'who');
  await page.until(() => bars().some(([name]) => name === 'Several people'), 'Expected bars for people');
  await page.type('Showing', 'number');
  await page.until(() => page.d.defaultView.location.search === '?by=who&show=number', 'Expected both choices to stay');
  await page.click('Tom');
  await page.click('Transit pass');
  await page.see('Regiobahn');
});

test('checking the types Pacts guessed', async () => {
  db.prepare("UPDATE contracts SET kind_guessed = 1 WHERE name IN ('Streaming', 'Transit pass', 'Joint account')").run();
  const kindOf = (name: string) => (db.prepare('SELECT kind || kind_guessed AS k FROM contracts WHERE name = ?').get(name) as any).k;
  const page = await signedIn('Nothing to do.');
  page.nav('Contracts');
  await page.click('Check the types of 3 contracts');
  await page.see('Are the types right?');
  const label = [...page.d.querySelectorAll('label')].find((l: any) => l.textContent.startsWith('Joint account')) as any;
  // With the arrow keys, some browsers choose every type on the way
  const select = page.d.getElementById(label.htmlFor);
  select.focus();
  for (const kind of ['insurance', 'home', 'loan', 'income', 'saving']) await page.type(label.textContent, kind);
  assert.equal(select.value, 'saving');
  await page.until(() => kindOf('Joint account') === 'saving0', 'Expected the last choice to be stored');
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual([kindOf('Joint account'), kindOf('Streaming'), select.value], ['saving0', 'subscription1', 'saving']);
  assert.deepEqual([page.d.querySelectorAll('.types select').length, page.d.activeElement], [3, select]); // still there, to look at again
  await page.click('The rest is right');
  await page.see('Building up');
  assert.equal(page.d.querySelector('main').textContent.includes('Check the types'), false);
  assert.equal(kindOf('Streaming'), 'subscription0');
  db.prepare("UPDATE contracts SET kind = 'subscription' WHERE name = 'Joint account'").run();
});

test('renaming someone and turning them into a thing', async () => {
  const page = await signedIn('Nothing to do.');
  await page.menu('Household');
  await page.click('Add someone or something');
  await page.type('Name', 'Katzen');
  await page.click('Next');
  await page.click('Person');
  const row = () => [...page.d.querySelectorAll('.member')].find((m: any) => /Katzen|Cats/.test(m.querySelector('b').textContent)) as any;
  const press = async (label: string) => {
    const button = () => [...(row()?.querySelectorAll('button') ?? [])].find((b: any) => b.textContent === label) as any;
    await page.until(button, `Expected “${label}”`);
    button().click();
  };
  const section = () => row()?.closest('section').querySelector('h2').textContent;
  await press('Make this a thing');
  await page.until(() => section() === 'Things', 'Expected Katzen under Things');
  await press('Rename');
  await page.type('New name', 'Cats');
  await press('Save');
  await page.until(() => row()?.querySelector('b').textContent === 'Cats' && !row().querySelector('form'), 'Expected the new name');
});

test('inviting someone', async () => {
  const page = await signedIn('Nothing to do.');
  await page.menu('Household');
  await page.click('Invite Mia');
  await page.see('It works once');
  const guest = open(page.d.querySelector('[aria-label="Invite link"]').value.replace(base, ''));
  await guest.see('Hello Mia.');
  assert.deepEqual(halves(guest), ['Hello Mia.', ['Username', 'Password'], 'Deutsch']);
  const late = open('/invite/used');
  await late.see('This invite is no longer valid');
  assert.deepEqual(halves(late), ['Pacts', [], 'Deutsch']);
  await guest.type('Username', 'mia');
  await guest.type('Password', 'short');
  await guest.click('Join');
  await guest.see('at least 10 characters');
  await guest.type('Password', 'long-enough-1');
  await guest.click('Join');
  await guest.see('Nothing to do.');
});

test('the very first login', async (t) => {
  const fresh = createApp(openDb(null), { today: () => TODAY, setupCode: 'let-me-in' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => fresh.once('listening', resolve));
  const usual = base;
  base = `http://127.0.0.1:${(fresh.address() as AddressInfo).port}`;
  t.after(() => {
    base = usual;
    fresh.close();
    fresh.closeAllConnections();
  });
  const page = open();
  await page.see('Welcome to Pacts.');
  assert.deepEqual(halves(page), ['Welcome to Pacts.', ['Your first name', 'Username', 'Password', 'Setup code'], 'Deutsch']);
  assert.equal(page.d.querySelector('main blockquote'), null);
  for (const [label, value] of [['Your first name', 'Ada'], ['Username', 'ada'], ['Password', 'long-enough-1'], ['Setup code', 'let-me-in']]) await page.type(label, value);
  await page.click('Start');
  await page.see('Hello Ada.');
});

test('changing the password', async () => {
  const page = await signedIn('Nothing to do.');
  await page.menu('Household');
  await page.click('Change password');
  await page.type('Current password', DEMO_PASSWORD);
  await page.type('New password', 'a-better-password');
  await page.click('Save', 'main form');
  await page.see('Your password is changed.');
});

test('choosing which contracts ask first', async () => {
  // Like after an import: nothing asks, and one has no date yet.
  const before = db.prepare('SELECT id, remind, terms FROM contracts').all() as { id: number; remind: number; terms: string }[];
  db.exec("UPDATE contracts SET remind = 0; UPDATE contracts SET terms = '{}' WHERE name = 'Gas heating'");
  const stored = (name: string) => db.prepare('SELECT remind, terms FROM contracts WHERE name = ?').get(name) as { remind: number; terms: string };

  const page = open();
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.click('Which ones should ask you first?');
  await page.see('Date missing');
  const box = (name: string) => [...page.d.querySelectorAll('.check')].find((l: any) => l.textContent.startsWith(name))?.querySelector('input') as any;
  assert.equal(box('Electricity').checked, false);
  box('Electricity').click();
  await page.until(() => box('Electricity').checked && stored('Electricity').remind, 'Expected Electricity to ask');

  assert.equal(box('Gas heating'), undefined);
  await page.click('Gas heating');
  await page.click('Save', 'main form');
  await page.see('Please add when the term ends');
  await page.type('Current term ends on', '31.12.2027');
  await page.type('Notice', '');
  await page.click('Save', 'main form');
  await page.see('Please add the notice');
  await page.type('Notice', '3');
  await page.click('Save', 'main form');
  await page.until(() => box('Gas heating')?.checked, 'Expected Gas heating with a date, set to ask');
  assert.deepEqual(JSON.parse(stored('Gas heating').terms), { termEnd: '2027-12-31', noticeValue: 3, noticeUnit: 'months' }); // left empty: not known, so not made up

  await page.click('Done');
  await page.see('Next up');
  const up = page.d.querySelector('.say p a[href^="/contracts/"]');
  assert.match(up.getAttribute('href'), /^\/contracts\/\d+$/);
  assert.match(up.parentElement.textContent, /^Next up: .+, in \w+ \d{4}\.$/);
  assert.equal(page.d.querySelector('main a[href="/ask"]'), null); // only offered while nothing asks
  for (const c of before) db.prepare('UPDATE contracts SET remind = ?, terms = ? WHERE id = ?').run(c.remind, c.terms, c.id);
});

test('contact details become links', async () => {
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'Gas heating'").get() as { id: number };
  const page = open(`/contracts/${id}/edit`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.type('Since', '05/31/2020');
  await page.click('Save', 'main form');
  await page.see('is not a date. Day, month and year');
  await page.type('Since', '31.5.2020');
  await page.type('Email', 'service@example.com');
  await page.type('Website', 'example.com');
  await page.click('Save', 'main form');
  await page.see('May 2020');
  const links = () => [...page.d.querySelectorAll('.details dd a:not([href^="/"])')].map((a: any) => a.getAttribute('href'));
  assert.deepEqual(links(), ['mailto:service@example.com', 'https://example.com/']);
  assert.deepEqual([...page.d.querySelectorAll('.details dd button')].map((b: any) => b.textContent).filter(Boolean), ['+ Add phone', '+ Add address']);
  await page.click('+ Add address');
  await page.type('Address', 'Street 1, Berlin');
  await page.click('Save', '.details');
  await page.until(() => links().at(-1) === 'https://www.openstreetmap.org/search?query=Street%201%2C%20Berlin', 'Expected the address on a map');
  assert.equal(links().length, 3); // the others are still there
  await page.click('Cancel contract…');
  await page.until(() => page.d.querySelector('a[href^="mailto:service@example.com?subject=K%C3%BCndigung"]'), 'Expected to open the letter as an email');
});

test('keeping a contract stops the questions about its date', async () => {
  const { id, terms, remind } = db.prepare("SELECT id, terms, remind FROM contracts WHERE name = 'Electricity'").get() as { id: number; terms: string; remind: number };
  db.prepare("UPDATE contracts SET terms = '{}', remind = 0, notes = ? WHERE id = ?").run('Green power\n\nFrom the contracts app:\nmeter: 4711\nemail: old@example.com\nTags: power', id);
  const page = open(`/contracts/${id}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Add when you can cancel');
  assert.equal(page.d.querySelector('.notes').textContent, 'Green power\n\nMeter: 4711');
  await page.see('old@example.com'); // among the details, although only the notes know it
  await page.click('Edit', '.my-notes');
  const area = page.d.querySelector('.my-notes textarea');
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(area), 'value')!.set!.call(area, 'See https://example.com/a. Ask me@example.com.');
  area.dispatchEvent(new page.d.defaultView.Event('input', { bubbles: true }));
  await page.click('Save', '.my-notes');
  await page.until(() => page.d.querySelector('.notes a')?.getAttribute('href') === 'https://example.com/a', 'Expected the note with a link');
  assert.equal(page.d.querySelectorAll('.notes a')[1].getAttribute('href'), 'mailto:me@example.com');
  assert.equal((db.prepare('SELECT notes FROM contracts WHERE id = ?').get(id) as any).notes, 'See https://example.com/a. Ask me@example.com.\n\nFrom the contracts app:\nemail: old@example.com\nTags: power');
  await page.click('Add a date');
  await page.see('Current term ends on');
  await page.click('Back', '.term');
  await page.click('Keep it, no reminder');
  await page.until(() => termOf(page) === 'It just runs | You’re keeping this. | Not sure I’m keeping this | Cancel contract…', 'Expected it to be kept');
  await page.click('Not sure I’m keeping this');
  await page.see('Add when you can cancel');

  page.nav('Now');
  await page.click('What’s ahead');
  await page.click('Choose what asks you first');
  await page.click('Electricity');
  await page.click('I’m keeping this');
  await page.see('You’re keeping one more contract, so Pacts leaves it alone.');
  assert.ok(![...page.d.querySelectorAll('summary')].some((s: any) => s.textContent.startsWith('Electricity')));
  db.prepare("UPDATE contracts SET terms = ?, remind = ?, keep = 0, notes = '' WHERE id = ?").run(terms, remind, id);
});

test('linking documents from Paperless', async () => {
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'Electricity'").get() as { id: number };
  const page = open(`/contracts/${id}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.click('Search in Paperless');
  await page.see('Nothing in Paperless seems to belong here'); // both documents are about gas
  await page.type('Search in Paperless', 'gas');
  await page.click('Search');
  await page.see('Gas contract');
  await page.see('Gas invoice');
  const button = (label: string) => page.d.querySelector(`button[aria-label="${label}"]`);
  button('Add Gas contract').click();
  await page.until(() => button('Remove Gas contract'), 'Expected the contract to be linked');
  assert.equal(button('Add Gas contract'), null);
  await page.type('Search in Paperless', 'invoice');
  await page.click('Search');
  await page.see('Found for “invoice”');
  await page.until(() => button('Add Gas invoice'), 'Expected the invoice');
  await page.click('Back');
  await page.see('Contract, 1 May 2024');
  assert.equal(page.d.querySelector('a[target="_blank"]').href, 'https://docs.example.com/documents/7/details');
});

test('taking everything from a sender at once', async () => {
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'Dog insurance'").get() as { id: number };
  const page = open(`/contracts/${id}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Pfotenschutz AG has 40 documents in Paperless. Do they all belong here?');
  const titles = () => [...page.d.querySelectorAll('.documents li a')].map((a: any) => a.textContent);
  assert.deepEqual(titles(), []); // one question, and not three more for single ones
  await page.click('Yes, all');
  await page.see('All 40 documents from Pfotenschutz AG');
  assert.deepEqual(titles(), ['Letter 40', 'Letter 39', 'Letter 38', 'All 40 documents from Pfotenschutz AG']);
  assert.equal(page.d.querySelector('.documents .found'), null);

  await page.click('Add or remove documents');
  const button = (label: string) => page.d.querySelector(`button[aria-label="${label}"]`);
  await page.until(() => button('Remove: All 40 documents from Pfotenschutz AG'), 'Expected the sender');
  await page.see('Nothing else found');
  button('Remove: All 40 documents from Pfotenschutz AG').click();
  await page.until(() => button('Add: All 40 documents from Pfotenschutz AG'), 'Expected to be able to add it again');
  await page.until(() => button('Add Letter 40'), 'Expected single ones to choose from');
  await page.click('Back');
  await page.see('Found in Paperless. Do they belong here?'); // the question for all was answered
  assert.ok(!page.d.querySelector('main').textContent.includes('Do they all belong here?'));
});

test('the tag of a contract can be copied, changed and used', async (t) => {
  t.after(() => { TAGS.length = 0; });
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'All-round cover'").get() as { id: number };
  const page = open(`/contracts/${id}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see(`Tag for Paperless: pacts:${id}`);
  await page.see('Pacts then asks here if they belong to it.');
  const edit = () => page.d.querySelector('button[aria-label="Edit the tag"]');
  const field = () => page.d.querySelector('#paperless-tag');
  edit().click();
  await page.until(field, 'Expected a field');
  assert.equal(field().value, `pacts:${id}`);
  page.d.querySelector('.documents form .quiet').click(); // "Cancel", but not the contract
  await page.see(`Tag for Paperless: pacts:${id}`);

  // Another name, for which Paperless has documents already
  TAGS.push({ id: 70, name: 'Rundum', documents: [7, 8] });
  edit().click();
  await page.type('Tag for Paperless', 'rundum');
  await page.click('Save', 'main form');
  await page.see('Tag for Paperless: rundum');
  await page.see('2 documents in Paperless have this contract’s tag. Show them all here?');
  edit().click();
  await page.type('Tag for Paperless', '');
  await page.click('Save', 'main form');
  await page.see(`Tag for Paperless: pacts:${id}`); // empty brings back the original one
  await page.until(() => !page.d.querySelector('.documents .found'), 'Expected no question for another tag');
  edit().click();
  await page.type('Tag for Paperless', 'rundum');
  await page.click('Save', 'main form');
  await page.click('Yes, all');
  await page.see('All 2 documents tagged Rundum');
  assert.equal(edit(), null); // linked, so there is nothing left to copy
});

test('every contract a page names can be opened from there', async () => {
  db.exec('CREATE TEMP TABLE sure AS SELECT id, kind_guessed FROM contracts; UPDATE contracts SET kind_guessed = 1');
  const page = open();
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.until(() => page.d.querySelector('.top-links'), 'Expected to be signed in');
  const w = page.d.defaultView;
  const all = db.prepare("SELECT id, name FROM contracts").all() as { id: number; name: string }[];
  const { contracts } = await (await w.fetch('/api/state')).json();
  for (const path of ['/', '/ahead', '/ask', '/tired', '/overview', '/overview?by=who&show=number', '/changes', '/contracts', '/contracts?by=company', '/types']) {
    w.history.pushState({}, '', path);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
    await new Promise((r) => setTimeout(r, 100));
    for (const d of page.d.querySelectorAll('main details:not([open])')) d.open = true;
    await new Promise((r) => setTimeout(r, 50));
    const main = page.d.querySelector('main');
    const named = all.filter((c) => main.textContent.includes(c.name));
    assert.ok(named.length > 0 && contracts.length === all.length, path);
    const line = [...page.d.querySelectorAll('.line')].map((x: any) => x.textContent).join(''); // the timeline opens what is picked
    const lost = named.filter((c) => !main.querySelector(`a[href="/contracts/${c.id}"]`) && !line.includes(c.name));
    assert.deepEqual(lost.map((c) => c.name), [], path);
  }
  db.exec('UPDATE contracts SET kind_guessed = (SELECT kind_guessed FROM sure WHERE sure.id = contracts.id); DROP TABLE sure');
});

test('marking contracts to come back to', async () => {
  const page = open('/contracts');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  const marked = () => (db.prepare('SELECT name FROM contracts WHERE revisit = 1 ORDER BY name').all() as any[]).map((c) => c.name).join();
  const reminder = () => page.d.querySelector('main a.revisit');
  const mark = async (name: string, expected: string) => {
    page.nav('Contracts');
    await page.click(name);
    await page.bookmark();
    await page.until(() => marked() === expected, `Expected ${expected} instead of ${marked()}`);
  };
  await page.see('Grouped by');
  page.nav('Now');
  await page.see('What’s ahead');
  const button = () => page.d.querySelector('.top .marked > button');
  const rows = () => [...page.d.querySelectorAll('.marked .pop-row')].map((r: any) => [[...r.children].map((x: any) => x.textContent).join(' | '), r.getAttribute('href')]);
  assert.equal(Boolean(reminder()), false);
  button().click(); // always there, and says what it is for
  await page.until(() => page.d.querySelector('.marked .pop-list')?.textContent === 'Come back soonNothing yet. Tap “Save” on a contract, and it shows up here.', 'Expected an explanation');
  button().click();

  await mark('Streaming', 'Streaming');
  await page.until(() => page.d.querySelector('.head .mark')?.textContent === 'Saved', 'Expected the bookmark to be on');
  await page.click('Edit details');
  await page.click('Save', 'main form'); // the form knows nothing about it
  await page.until(() => page.d.querySelector('.head .mark')?.textContent === 'Saved', 'Expected the bookmark to be still on');
  assert.equal(marked(), 'Streaming');
  // The way back, the company and the people, then the name, how it stands and the mark
  assert.deepEqual([...page.d.querySelectorAll('.crumbs li')].map((x: any) => x.textContent), ['All contracts', 'Filmhaus', 'Lena, Tom, Mia']);
  assert.deepEqual([...page.d.querySelectorAll('.title > *')].map((x: any) => x.textContent), ['Streaming', 'Active', 'Saved']);
  assert.equal(page.d.querySelector('.head .mark').title, 'Come back to this soon');
  page.nav('Now');
  await page.until(() => reminder()?.textContent === 'Come back to Streaming', 'Expected the name on the start page');
  reminder().click();
  await page.bookmark();
  await page.until(() => marked() === '', 'Expected the mark to be gone');

  await mark('Mortgage', 'Mortgage'); // also what is paid off
  await mark('Streaming', 'Mortgage,Streaming');
  page.nav('Now');
  await page.until(() => reminder()?.textContent === 'Come back to two contracts', 'Expected both on the start page');
  // On wide screens it is beside the eye, and opens in the same way
  assert.deepEqual([button().getAttribute('aria-label'), button().parentElement.nextElementSibling.classList.contains('lately')], ['Come back soon', true]);
  button().click();
  await page.until(() => rows().length === 2, 'Expected both contracts');
  const id = (name: string) => (db.prepare('SELECT id FROM contracts WHERE name = ?').get(name) as any).id;
  assert.deepEqual(rows().sort(), [['Mortgage | Kontor Bank | €1,180.00 a month', `/contracts/${id('Mortgage')}`], ['Streaming | Filmhaus | €15.00 a month', `/contracts/${id('Streaming')}`]]);
  assert.equal(Boolean(page.d.querySelector('.marked .pop-more')), false);
  page.d.querySelector(`.marked a[href="/contracts/${id('Mortgage')}"]`).click();
  await page.see('Paid off in 2045.');
  await page.until(() => !rows().length, 'Expected the list to close');
  assert.equal(page.d.querySelector('main .red'), null); // nobody cancels a loan here
  page.nav('Now');
  await page.until(reminder, 'Expected the start page');
  reminder().click();
  await page.see('Only the ones to come back to');
  const names = () => [...page.d.querySelectorAll('.group li')].map((li: any) => li.querySelector('span').textContent);
  assert.deepEqual(names(), ['MortgageHome · come back soon', 'StreamingLeisure · come back soon']);
  await page.click('Only the ones to come back to');
  await page.until(() => names().length > 2, 'Expected all contracts');
  db.exec('UPDATE contracts SET revisit = 1 WHERE id IN (SELECT id FROM contracts LIMIT 7)');
  page.d.dispatchEvent(new page.d.defaultView.Event('visibilitychange'));
  button().click();
  await page.until(() => rows().length === 6, 'Expected only some of them');
  await page.click('Come back to', '.marked');
  await page.see('Only the ones to come back to');
  db.exec('UPDATE contracts SET revisit = 0');
});

test('a loan or pension without details leads to the form, and then shows its chart', async () => {
  const id = (name: string) => (db.prepare('SELECT id FROM contracts WHERE name = ?').get(name) as any).id;
  const [loan, pension] = [id('Car loan'), id('Private pension')];
  const before = db.prepare('SELECT id, loan, saving, since FROM contracts WHERE id IN (?, ?)').all(loan, pension) as any[];
  const statements = db.prepare('SELECT * FROM statements WHERE contract_id = ?').all(pension) as any[];
  db.prepare('UPDATE contracts SET loan = NULL WHERE id = ?').run(loan);
  db.prepare('UPDATE contracts SET saving = NULL, since = NULL WHERE id = ?').run(pension);
  db.prepare('DELETE FROM statements WHERE contract_id = ?').run(pension);

  const page = open(`/contracts/${loan}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  const chart = () => Boolean(page.d.querySelector('.plan .chart'));
  const link = () => [...page.d.querySelectorAll('.plan a')].some((a: any) => a.textContent === 'Go to the details');
  await page.see('Add the loan details to see when it’s paid off.');
  assert.equal(chart(), false);
  await page.click('Go to the details');
  await page.type('Amount borrowed in €', '14000');
  await page.type('Interest rate in %', '3.9');
  await page.type('Started on', '01.01.2025');
  await page.click('Save', 'main form');
  await page.see('Paid off in 20');
  assert.deepEqual([chart(), link()], [true, false]);

  page.nav('Contracts');
  await page.click('Private pension');
  await page.see('Add the payout date to see what’s ahead. Add when it started to see how it grows.');
  assert.equal(chart(), false);
  await page.click('Go to the details');
  await page.type('Pays out from', '01.07.2058');
  await page.type('Expected in €', '380');
  await page.click('Save', 'main form');
  await page.see('About €380 a month from 2058.');
  await page.see('Add when it started to see how it grows.'); // an amount, but still no line to draw
  assert.deepEqual([chart(), link()], [false, true]);
  await page.click('Go to the details');
  await page.type('Since', '01.06.2014');
  await page.click('Save', 'main form');
  await page.see('Drag to any year');
  assert.deepEqual([chart(), link()], [true, false]);

  for (const c of before) db.prepare('UPDATE contracts SET loan = ?, saving = ?, since = ? WHERE id = ?').run(c.loan, c.saving, c.since, c.id);
  for (const s of statements) db.prepare('INSERT INTO statements (id, contract_id, date, value, paid_in) VALUES (?, ?, ?, ?, ?)').run(s.id, s.contract_id, s.date, s.value, s.paid_in);
});

test('back leads to the same place in a list, with the same parts open', async () => {
  const page = open('/contracts?by=company');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Only one contract');
  const w = page.d.defaultView;
  const at = () => [w.location.pathname + w.location.search, w.scrollY, ...[...page.d.querySelectorAll('main details')].map((d: any) => d.open)].join();
  const arrive = (place: string) => page.until(() => at() === place, `Expected ${place} instead of ${at()}`);
  const scroll = (y: number) => {
    w.scrollY = y;
    w.dispatchEvent(new w.Event('scroll'));
  };
  /** Opens the last part and scrolls down to it. */
  const settle = async () => {
    const last = [...page.d.querySelectorAll('main details')].at(-1) as any;
    last.open = true;
    await new Promise((r) => setTimeout(r, 30)); // the browser says so a moment later
    scroll(900);
    return at();
  };
  const fresh = at();
  const list = await settle();
  assert.notEqual(list, fresh);
  const contract = async () => {
    [...page.d.querySelectorAll('main details a')].at(-1)!.click();
    await page.until(() => /^\/contracts\/\d+$/.test(w.location.pathname) && w.scrollY === 0, 'Expected the top of a contract');
  };

  await contract();
  scroll(300);
  w.history.back();
  await arrive(list);
  await contract();
  await page.click('Edit details');
  await page.click('Save', 'main form');
  await page.click('All contracts'); // the link does the same, with the grouping
  await arrive(list);
  await page.type('Showing', '1'); // another choice stays where it is
  await page.until(() => w.location.search === '?by=company&for=1' && w.scrollY === 900, 'Expected no jump');

  page.nav('Overview');
  await page.see('Where it goes');
  assert.equal(w.scrollY, 0);
  const overview = await settle();
  await contract();
  await page.click('All contracts');
  await page.see('Grouped by');
  assert.deepEqual([w.location.pathname + w.location.search, w.scrollY], ['/contracts', 0]); // from the top, as nobody came from there
  w.history.go(-2);
  await arrive(overview);
  // A new visit starts over, also for the next way back
  page.nav('Contracts');
  await page.see('Grouped by');
  page.nav('Overview');
  await page.see('Where it goes');
  const closed = at();
  assert.notEqual(closed, overview);
  page.nav('Now');
  await page.click('What’s ahead');
  await page.see('Choose what asks you first');
  w.history.go(-2);
  await arrive(closed);
});

test('found documents, links to related contracts and the switch', async () => {
  const gas = db.prepare("SELECT id, company, category, remind FROM contracts WHERE name = 'Gas heating'").get() as { id: number; company: string; category: string; remind: number };
  db.prepare("DELETE FROM decisions WHERE contract_id = ?").run(gas.id);
  const page = open(`/contracts/${gas.id}`);
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Do they belong here?');
  page.d.querySelector('button[aria-label="Add Gas contract"]').click();
  await page.see('Does it belong here?');
  page.d.querySelector('button[aria-label="Not this one: Gas invoice"]').click();
  await page.until(() => !page.d.querySelector('.found'), 'Expected nothing more to be offered');
  assert.equal(page.d.querySelectorAll('.documents .row').length, 1);
  assert.equal((db.prepare('SELECT document_id AS id FROM rejected_documents WHERE contract_id = ?').get(gas.id) as any).id, 8);

  const ask = () => [...page.d.querySelectorAll('.term button')].find((b: any) => /(remind|ask) me/i.test(b.textContent)) as any;
  const before = ask().textContent;
  ask().click();
  await page.until(() => ask().textContent !== before, 'Expected the other choice');
  db.prepare('UPDATE contracts SET remind = ? WHERE id = ?').run(gas.remind, gas.id);

  const names = () => [...page.d.querySelectorAll('.group li a span:first-child')].map((x: any) => x.firstChild.textContent).sort();
  const expected = (column: string, value: string) => (db.prepare(`SELECT name FROM contracts WHERE ${column} = ? ORDER BY name`).all(value) as { name: string }[]).map((x) => x.name);
  await page.click(gas.company, '.about');
  await page.see(`Only ${gas.company}`);
  assert.deepEqual(names(), expected('company', gas.company));
  await page.click('Gas heating');
  const company = () => page.d.querySelector('.details a[href*="company="]');
  await page.until(company, 'Expected a link to the company');
  company().click();
  await page.see(`Only ${gas.company}`);
  assert.deepEqual(names(), expected('company', gas.company));
  await page.click('Gas heating');
  const category = () => page.d.querySelector('.details a[href*="category="]');
  await page.until(category, 'Expected a link to the category');
  category().click();
  await page.see(`Only ${gas.category}`);
  assert.deepEqual(names(), expected('category', gas.category));
  await page.click(`Only ${gas.category}`);
  await page.until(() => page.d.defaultView.location.search === '', 'Expected all contracts again');
});

test('each contract shows when it was last updated', async () => {
  const { id } = db.prepare("SELECT id FROM contracts WHERE name = 'Gas heating'").get() as { id: number };
  const page = open(`/contracts/${id}`);
  const today = `Last updated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const longAgo = async () => {
    db.prepare("UPDATE contracts SET updated_at = '2026-05-03 10:00:00' WHERE id = ?").run(id);
    page.d.dispatchEvent(new page.d.defaultView.Event('visibilitychange'));
    await page.see('Last updated 3 May 2026');
  };
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Last updated');
  await longAgo();
  for (let i = 0; i < 2; i++) await page.bookmark();
  await page.see(today);
  // Documents are linked without loading everything again, but the date has to follow
  await longAgo();
  await page.click('Add or remove documents');
  await page.until(() => page.d.querySelector('button[aria-label="Remove Gas contract"]'), 'Expected the linked document');
  page.d.querySelector('button[aria-label="Remove Gas contract"]').click();
  await page.until(() => page.d.querySelector('button[aria-label="Add Gas contract"]'), 'Expected it to be removed');
  await page.click('Back');
  await page.see(today);
  await longAgo();
  await page.until(() => page.d.querySelector('button[aria-label="Add Gas contract"]'), 'Expected the document to be offered');
  page.d.querySelector('button[aria-label="Add Gas contract"]').click();
  await page.see(today);
});

test('a wrong date only stops the page that asks for it', async () => {
  const page = open('/add');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.click('Something I’m saving for');
  await page.type('Name', 'Old age');
  for (const _ of [2, 3, 4]) await page.click('Next');
  await page.type('Pays out from', '31.02.2050');
  await page.click('Next');
  await page.see('Pays out from: “31.02.2050” is not a date.');
  await page.click('Back');
  await page.see('Question 4 of 6');
  await page.click('Next');
  await page.see('Question 5 of 6');
  await page.type('Pays out from', '28.02.2050');
  await page.click('Next');
  await page.see('Question 6 of 6');

  // A start that cannot be right was stored long ago
  const { id, terms, since, remind } = db.prepare("SELECT id, terms, since, remind FROM contracts WHERE name = 'Gas heating'").get() as { id: number; terms: string; since: string | null; remind: number };
  db.prepare("UPDATE contracts SET terms = '{}', since = '0026-09-01', remind = 0 WHERE id = ?").run(id);
  const other = open(`/contracts/${id}`);
  await other.type('Username', 'lena');
  await other.type('Password', 'a-better-password');
  await other.click('Sign in');
  await other.click('Add a date');
  await other.type('Current term ends on', '31.12.2027');
  await other.type('Notice', '1');
  await other.click('Save', '.term');
  await other.until(() => (db.prepare('SELECT terms FROM contracts WHERE id = ?').get(id) as any).terms.includes('2027-12-31'), 'Expected the term to be stored');
  db.prepare('UPDATE contracts SET terms = ?, since = ?, remind = ? WHERE id = ?').run(terms, since, remind, id);
});

test('what brings in money, and leaving the form without saving', async () => {
  const page = open('/add');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.click('Something that brings money');
  await page.type('Name', 'Rent from tenants');
  await page.click('Next');
  await page.click('Next');
  await page.see('What comes in?');
  await page.type('Amount in €', '1.200,50');
  for (let i = 0; i < 2; i++) await page.click('Next');
  await page.click('Save', 'main form');
  await page.click('See it');
  await page.see('You get€1,200.50 a month');
  await page.see('It just runs');
  assert.equal(termOf(page), 'It just runs | Cancel contract…'); // no questions about keeping it
  const stored = () => db.prepare("SELECT id, name, kind, direction, amount FROM contracts WHERE name = 'Rent from tenants'").get() as { id: number };
  const { id, ...before } = stored();
  assert.deepEqual(before, { name: 'Rent from tenants', kind: 'income', direction: 'income', amount: 1200.5 });

  await page.click('Edit details');
  await page.type('Amount in €', '9');
  await page.type('Name', 'Oops');
  await page.type('Type', 'loan');
  await page.click('Discard changes');
  await page.see('You get€1,200.50 a month');
  assert.deepEqual({ ...stored() }, { id, ...before });
  await page.click('Edit details');
  await page.until(() => [...page.d.querySelectorAll('input')].some((i: any) => i.value === '1200.5'), 'Expected the form to start over');

  // For a limited time, with someone asking to be reminded
  const set = db.prepare('UPDATE contracts SET terms = ?, remind = ?, keep = 0 WHERE id = ?');
  const reload = () => page.d.dispatchEvent(new page.d.defaultView.Event('visibilitychange')); // as if someone came back to the tab
  const reopen = async (expected: string) => {
    page.nav('Contracts');
    await page.click('Rent from tenants');
    reload();
    await page.until(() => termOf(page) === expected, `Expected “${expected}” instead of “${termOf(page)}”`);
  };
  const term = (termEnd: string) => JSON.stringify({ termEnd, noticeValue: 1, noticeUnit: 'months', renewalMonths: 0 });
  set.run('{}', 1, id);
  await reopen('When can you cancel? | Add when you can cancel, and Pacts reminds you in time. | Add a date | Keep it, no reminder | Cancel contract…');
  set.run(term('2027-03-20'), 0, id);
  await reopen('Runs until 20 March 2027 | Cancel contract…');
  set.run(term('2027-02-20'), 0, id);
  await reopen('How does it go on? | The term ended on 20 February 2027. Please add how it goes on. | Add a date | Keep it, no reminder | Cancel contract…');
  await page.click('Keep it, no reminder');
  await page.see('It just runs');

  // What asks can be switched off and on again in the same list
  set.run(term('2028-12-31'), 1, id);
  reload();
  page.nav('Overview');
  await page.see('from two contracts.');
  page.nav('Now');
  await page.click('What’s ahead');
  await page.click('Choose what asks you first');
  const box = () => [...page.d.querySelectorAll('.check')].find((l: any) => l.textContent.startsWith('Rent from tenants'))?.querySelector('input') as any;
  await page.until(() => box()?.checked, 'Expected the rent to ask');
  box().click();
  await page.until(() => box() && !box().checked, 'Expected the rent to stay in the list');
  set.run('{}', 0, id);
  reload();

  page.nav('Overview');
  await page.see('€3,651 a month comes in, from two contracts.');
  assert.ok(![...page.d.querySelectorAll('.bars li li')].some((li: any) => li.textContent.startsWith('Rent from tenants'))); // that is where it goes
  await page.click('two contracts');
  await page.see('Only Income');
  assert.deepEqual([...page.d.querySelectorAll('.group h2')].map((h: any) => h.textContent), ['Income']);

  // A pension that is paid out counts as income as well
  db.prepare("UPDATE contracts SET kind = 'saving' WHERE id = ?").run(id);
  reload();
  page.nav('Overview');
  await page.click('two contracts');
  await page.until(() => page.d.querySelectorAll('.group li').length === 2, 'Expected as many as the line says');
  // Without an amount there is nothing to say about it
  db.exec("CREATE TEMP TABLE earned AS SELECT id, amount FROM contracts WHERE direction = 'income'; UPDATE contracts SET amount = 0 WHERE direction = 'income'");
  const again = open('/overview');
  await again.type('Username', 'lena');
  await again.type('Password', 'a-better-password');
  await again.click('Sign in');
  await again.see('a year');
  assert.ok(!again.d.querySelector('main').textContent.includes('comes in'));
  db.exec('UPDATE contracts SET amount = (SELECT amount FROM earned WHERE earned.id = contracts.id) WHERE id IN (SELECT id FROM earned); DROP TABLE earned');
  db.prepare('DELETE FROM contracts WHERE id = ?').run(id);
});

test('everything in German, and switching the language', async () => {
  const page = open('/', 'de');
  await page.type('Benutzername', 'lena');
  await page.type('Passwort', 'wrong');
  await page.click('Anmelden');
  await page.see('Benutzername oder Passwort ist falsch'); // comes from the API
  await page.type('Passwort', 'a-better-password');
  await page.click('Anmelden');
  await page.until(() => page.d.querySelector('.top-links')?.textContent.startsWith('JetztVerträgeÜberblick'), 'Expected a German menu');
  assert.equal(page.d.documentElement.lang, 'de');
  page.nav('Verträge');
  await page.see('Wird abbezahlt');
  await page.click('Mortgage');
  await page.see('Zinssatz');
  await page.see('1,9 %');
  await page.click('Angaben bearbeiten');
  await page.click('Speichern'); // "1,9" is read back as it was shown
  await page.see('1,9 %');
  await page.click('Angaben bearbeiten');

  // Dates look the same in every browser, and the calendar fills in the same field
  const start = () => [...page.d.querySelectorAll('.field')].find((f: any) => f.textContent.startsWith('Beginn')) as any;
  await page.until(start, 'Expected the start of the loan');
  const [written, calendar] = start().querySelectorAll('input');
  const { start: stored } = JSON.parse((db.prepare("SELECT loan FROM contracts WHERE name = 'Mortgage'").get() as any).loan);
  assert.deepEqual([written.type, written.value, written.placeholder, calendar.type, calendar.value], ['text', stored.split('-').reverse().join('.'), 'TT.MM.JJJJ', 'date', stored]);
  const put = (field: any, value: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new page.d.defaultView.Event('input', { bubbles: true }));
  };
  put(calendar, '2018-09-01');
  await page.until(() => written.value === '01.09.2018', 'Expected the picked date');
  written.focus();
  put(written, '2.9.18');
  await page.until(() => calendar.value === '2018-09-02', 'Expected the calendar to follow');
  written.blur();
  await page.until(() => written.value === '02.09.2018', 'Expected the date in full');
  // Keys pressed after picking a date belong to the field people see
  const press = (key: string) => !calendar.dispatchEvent(new page.d.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  for (const key of ['Backspace', 'Delete', 'ArrowUp', '3']) {
    calendar.focus();
    assert.equal(press(key), true, key);
    assert.equal(page.d.activeElement, written);
  }
  await page.until(() => written.value === '3', 'Expected a new date to begin');
  calendar.focus();
  assert.deepEqual([press('Tab'), press('Escape'), page.d.activeElement === calendar], [false, false, true]);
  put(written, '');
  await page.until(() => calendar.value === '', 'Expected an empty calendar');
  put(calendar, stored);

  await page.type('Name', 'Half a na');
  const box = page.d.querySelector('main form');
  await page.menu('English');
  await page.see('Save');
  assert.equal(page.d.defaultView.localStorage.getItem('pacts-language'), 'en');
  assert.equal(page.d.documentElement.lang, 'en');
  assert.equal(page.d.querySelector('main form'), box); // still the same form, with what was typed
  assert.equal([...box.querySelectorAll('input')][0].value, 'Half a na');
  await page.menu('Deutsch');
  await page.see('Speichern');
  assert.ok([...page.d.querySelectorAll('.menu-foot button')].some((b: any) => b.textContent === 'English')); // also on phones
});

test('all contracts by company', async () => {
  const page = open('/contracts');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.see('Paying off');
  await page.type('Grouped by', 'company');
  await page.see('Only one contract');
  const { company, n } = db.prepare("SELECT company, COUNT(*) AS n FROM contracts WHERE company <> '' GROUP BY company ORDER BY n DESC, company LIMIT 1").get() as { company: string; n: number };
  assert.ok(n > 1);
  const first = page.d.querySelector('.group');
  assert.equal(first.querySelector('h2').textContent, company);
  assert.equal(first.querySelectorAll('li').length, n);
  await page.type('Showing', '1');
  await page.until(() => page.d.defaultView.location.search === '?by=company&for=1', 'Expected both choices to stay');
});

test('several insurances in one contract', async () => {
  const page = open('/contracts');
  await page.type('Username', 'lena');
  await page.type('Password', 'a-better-password');
  await page.click('Sign in');
  await page.click('All-round cover');
  await page.see('What’s included');
  const blocks = () => [...page.d.querySelectorAll('.blocks li')].map((li: any) => [...li.querySelectorAll('h3, .bar span, p')].map((x: any) => x.textContent));
  assert.deepEqual(blocks(), [
    ['Liability', '€7.50 a month', 'Covers up to €10,000,000. You pay the first €150 yourself.', 'Number RS-7741-1'],
    ['Legal costs', '€16.50 a month', 'Covers up to €1,000,000. You pay the first €250 yourself.', 'Work and traffic, but not rent', 'Number RS-7741-2'],
    ['Bicycle theft', '€8.00 a month', 'Covers up to €4,000.', 'Only if it was locked. Keep the receipt.', 'Number RS-7741-3'],
  ]);
  assert.ok(page.d.querySelector('button[aria-label="Copy: Number RS-7741-2"]'));
  assert.match(page.d.querySelector('.costs').textContent, /^CostYou pay€32\.00 a month/);
  await page.click('Edit details');
  await page.click('Remove'); // the first one
  await page.type('Share of the cost in €', '17');
  const long = `Work and traffic\n\n${'Not rent. '.repeat(60)}End`;
  await page.type('Note', long);
  assert.equal(page.d.querySelector('.block textarea').value, long); // a field of one line would drop the line breaks
  await page.click('Save', 'main form');
  await page.until(() => blocks().length === 2, 'Expected one less');
  assert.equal(page.d.querySelector('.blocks .notes').textContent, long);
  assert.deepEqual(blocks().map(([name, price]) => [name, price]), [['Legal costs', '€17.00 a month'], ['Bicycle theft', '€8.00 a month']]);

  // From one insurance to several
  page.nav('Contracts');
  await page.click('Home contents');
  await page.see('Covers up to €65,000.');
  assert.deepEqual(blocks(), []);
  await page.click('Edit details');
  await page.click('Add another insurance');
  await page.until(() => page.d.querySelectorAll('main [role="group"].block').length === 2, 'Expected two');
  await page.click('Save', 'main form');
  await page.see('Please give each insurance a name.');
  await page.type('Name of the insurance', 'Contents'); // the other one stays empty
  await page.click('Save', 'main form');
  await page.until(() => blocks().length === 1, 'Expected the one with a name');
  assert.deepEqual(blocks(), [['Contents', 'Covers up to €65,000.']]);
});

test('none of this caused an error in the console', () => assert.deepEqual(errors, []));
