import type { Frequency } from '../types.ts';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const count = (n: number, one: string) => `${WORDS[n] ?? n} ${one}${n === 1 ? '' : 's'}`;
const addNotice = (keep: boolean) => (keep ? '' : ' Add the notice period, and Pacts can ask you in time.');
/** What happens if nobody decides. Months are undefined if that is not known. */
const otherwise = (months?: number) => (months ? `, or it runs for another ${months === 1 ? 'month' : `${months} months`}` : months === 0 ? ', or it runs on' : '');
const guaranteed = (amount: string) => (amount ? ` ${amount} is guaranteed.` : '');

export const en = {
  locale: 'en-GB',
  switchTo: 'Deutsch',
  today: 'Today',
  moment: 'One moment…',
  save: 'Save',
  back: 'Back',
  done: 'Done',
  remove: 'Remove',
  search: 'Search',
  allContracts: 'All contracts',
  seeContract: 'See the contract',
  addOne: 'Add one',
  cancelIt: 'Cancel it',
  keeping: 'I’m keeping this',
  tired: 'Tired of something?',
  whichAsk: 'Which ones should ask you first?',
  nothingRuns: 'Nothing is running right now.',
  anyTime: 'You can cancel any time.',
  noLink: 'Pacts can’t be reached right now.',
  wentWrong: 'Something went wrong',
  a: (cost: string) => `${cost} a month`,
  percent: (rate: number) => `${rate}%`,
  frequency: { weekly: 'a week', 'bi-weekly': 'every two weeks', monthly: 'a month', quarterly: 'a quarter', yearly: 'a year', 'one-time': 'once' } as Record<Frequency, string>,
  categories: { Home: 'Home', Insurance: 'Insurance', 'Phone & Internet': 'Phone & Internet', Mobility: 'Mobility', Leisure: 'Leisure', Money: 'Money', Retirement: 'Retirement', Other: 'Other' } as Record<string, string>,

  nav: { now: 'Now', ahead: 'What’s ahead', household: 'Household', main: 'Main', menu: 'Menu', close: 'Close', signOut: 'Sign out', sharedBy: (names: string) => `Shared by ${names}`, signedInAs: (name: string) => `Signed in as ${name}` },

  now: {
    openQuestions: (n: number) => `${n} questions open`,
    pick: (n: number) => `${count(n, 'date')}. Pick one on the line.`,
    hello: (name: string) => `Hello ${name}.`,
    first: 'Add your first contract, and Pacts tells you when it needs you.',
    nothing: 'Nothing to do.',
    next: (what: string, when: string) => `Next up: ${what}, in ${when}.`,
    justRuns: 'Everything just runs.',
    undo: 'Undo',
  },
  ahead: { nothing: 'Nothing. Everything just runs.', open: (n: number) => `${count(n, 'question')} open`, choose: 'Choose what asks you first' },
  timeline: { zoomOut: 'Zoom out', dates: (n: number) => count(n, 'date') },
  chart: { year: 'Year', drag: 'Drag to any year', left: (amount: string) => `${amount || 'nothing'} left`, paidIn: (amount: string) => `${amount || 'nothing'} paid in`, leftOf: (name: string) => `What is left of ${name} each year`, paidInto: (name: string) => `What is paid into ${name} each year` },

  events: {
    deadline: (name: string) => `${name}: keep or cancel`,
    ends: (name: string) => `${name} ends`,
    termEnds: (name: string) => `${name}: term ends`,
    rate: (name: string) => `${name} needs a new rate`,
    payoff: (name: string) => `${name} paid off`,
    paysOut: (name: string) => `${name} pays out`,
    starts: (name: string) => `${name} starts`,
    send: (name: string) => `${name}: send your letter`,
  },
  messages: {
    keepIt: (name: string) => `${name}. Keep it?`,
    decide: (by: string, months?: number) => `Decide by ${by}${otherwise(months)}.`,
    askBefore: 'We’ll ask you a month before.',
    ends: (name: string) => `${name} ends.`,
    cancelledUntil: (date: string) => `It’s cancelled and runs until ${date}.`,
    termEnds: (name: string) => `${name}. Term ends.`,
    runsUntil: (date: string, keep: boolean) => `It runs until ${date}.${addNotice(keep)}`,
    newRate: (year: string) => `New rate in ${year}.`,
    rateEnds: (name: string, when: string, left: string) => `The fixed rate of your ${name} ends in ${when}, with about ${left} left. We’ll remind you a year before.`,
    paidOff: (year: string) => `Paid off in ${year}.`,
    sameRate: (name: string) => `${name}, if the rate stays the same.`,
    lessToPay: (amount: string) => `That’s ${amount} a month less to pay.`,
    addPayout: 'Add the payout date to see what’s ahead.',
    savingFrom: (name: string, year: string) => `${name} from ${year}.`,
    addExpected: (amount: string) => `Add the expected payout to see what you’ll get.${guaranteed(amount)}`,
    monthlyFrom: (amount: string, year: string) => `About ${amount} a month from ${year}.`,
    onceIn: (amount: string, year: string) => `About ${amount} in ${year}.`,
    estimate: (name: string, amount: string) => `${name}. This is an estimate.${guaranteed(amount)}`,
    facts: (company: string, cost: string, names: string) => `${[[company, cost].filter(Boolean).join(', '), names && `For ${names}`].filter(Boolean).map((part) => `${part}.`).join(' ')}`,
  },
  when: {
    ends: (date: string) => `ends ${date}`, cancelled: 'cancelled', until: (date: string) => `until ${date}`, in: (year: string) => `in ${year}`, from: (year: string) => `from ${year}`,
    check: 'check end date', anyTime: 'any time', by: (date: string) => `by ${date}`,
  },

  task: {
    send: 'Send your letter.',
    late: (name: string, date: string) => `The deadline for ${name} was ${date}. Send it anyway, so it ends as soon as possible.`,
    onlyOnce: (name: string, company: string, by: string) => `${name} is only cancelled once ${company || 'the company'} has your letter${by && `, by ${by}`}.`,
    done: { keep: 'Kept.', later: 'We’ll ask again in a week.', cancel: '', sent: 'Done. We’ll keep it in view until it ends.' },
    letter: 'Your letter', copyLetter: 'Copy the letter', asEmail: 'Open as email', copied: 'Copied', copyByHand: 'Please copy it by hand',
    keep: 'Keep it', sent: 'I’ve sent it', keepAfterAll: 'Keep it after all', gotIt: 'Got it', later: 'Ask me next week',
  },

  contract: {
    cancelledUntil: (date: string) => `Cancelled. It runs until ${date}.`, cancelled: 'Cancelled.',
    addLoan: 'Add the loan details to see when it’s paid off.',
    neverPaidOff: 'At this payment it never gets paid off. Please check the details.',
    keeping: 'You’re keeping this. It just runs.',
    addCancel: 'Add when you can cancel, and Pacts reminds you in time.',
    termOver: (date: string) => `The term ended on ${date}. Please add how it goes on.`,
    by: (date: string, months?: number) => `Cancel by ${date}${otherwise(months)}.`,
    addDate: 'Add a date',
    for: 'for',
    soFar: (amount: string, since: string) => `About ${amount} since ${since}.`, since: (date: string) => `Since ${date}.`,
    loan: (amount: string, year: string, rate: string) => `${amount} borrowed in ${year}, at ${rate} interest.`,
    copy: 'Copy', edit: 'Edit', editAll: 'Edit all', askMe: 'Ask me before it renews', notSure: 'Not sure I’m keeping this', undoCancel: 'Undo cancellation', cancel: 'Cancel this contract',
    notes: 'Notes', writeNote: 'Write a note',
    details: 'Details', termEnds: 'Term ends', notice: 'Notice', noNotice: 'None', renews: 'Then renews for', after: 'After that', anyTime: 'Cancel any time', sinceLabel: 'Since', number: 'Number',
    noticeTo: { 'month-end': 'to the end of a month', 'quarter-end': 'to the end of a quarter', 'year-end': 'to the end of the year' } as Record<string, string>,
    addContact: (missing: string) => `Add ${missing}`, contactWords: { phone: 'phone', email: 'email', address: 'address' },
    /** Lines the import wrote into the notes. Everything else is shown as it is. */
    oldLabels: {} as Record<string, string>,
  },

  documents: {
    title: 'Documents', for: (name: string) => `Documents for ${name}`, noNames: 'Paperless can’t be reached right now, so the names are missing.',
    change: 'Add or remove documents', missing: (id: number) => `Document ${id} is not in Paperless any more`, unnamed: (id: number) => `Document ${id}`,
    add: 'Add', addNamed: (title: string) => `Add ${title}`, removeNamed: (title: string) => `Remove ${title}`, search: 'Search in Paperless',
    belongs: (n: number) => `Found in Paperless. ${n === 1 ? 'Does it' : 'Do they'} belong here?`, reject: 'Not this one', rejectNamed: (title: string) => `Not this one: ${title}`,
    foundFor: (text: string) => `Found for “${text}”`, suggested: 'Could belong here', nothing: 'Nothing found. Try another word.',
  },

  all: { only: (name: string) => `Only ${name}`, showAll: (name: string) => `Stop showing only ${name}`, showing: 'Showing', everything: 'everyone and everything', none: 'No contracts here yet.', loans: 'Paying off', savings: 'Building up', running: 'Running', cancelled: 'Cancelled', groupedBy: 'Grouped by', by: { kind: 'type', company: 'company' }, single: 'Only one contract', noCompany: 'No company given' },
  tiredPage: {
    sum: (amount: string) => `This all just runs, for ${amount} a month.`,
    endsOn: (date: string) => `Cancel today, and it ends on ${date}.`,
    unknown: 'Pacts doesn’t know yet when you can cancel this.',
  },
  ask: {
    intro: 'Pacts asks 30 days before the last day to cancel. The others just run.',
    cancelBy: (date: string) => `Cancel by ${date}`,
    missing: 'Date missing',
    missingText: (n: number) => `Pacts can’t ask about ${n === 1 ? 'this one' : `these ${n}`} yet. Add a date where you might want to cancel. For the others, choose “I’m keeping this”.`,
    kept: (n: number) => `You’re keeping ${count(n, 'more contract').toLowerCase()}, so Pacts leaves ${n === 1 ? 'it' : 'them'} alone.`,
    anyTime: (n: number) => `${count(n, 'contract')} can be cancelled any time, so there’s nothing to ask.`,
    onceDated: 'Asks you as soon as it has a date',
    needNotice: 'Please add the notice, or 0 if there is none.',
  },

  fields: {
    name: 'Name', company: 'Company', with: 'With', kind: 'This is something', kinds: { running: 'I use', loan: 'I owe', saving: 'I’m saving for' },
    category: 'Filed under', cost: 'Cost in €', often: 'How often',
    frequency: { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', weekly: 'Weekly', 'bi-weekly': 'Every two weeks', 'one-time': 'Once' } as Record<Frequency, string>,
    borrowed: 'Amount borrowed in €', rate: 'Interest rate in %', started: 'Started on', fixedUntil: 'Rate fixed until', fixedHint: 'Leave empty if it’s fixed to the end',
    paysFrom: 'Pays out from', paidOut: 'Paid out', payout: { monthly: 'Every month', once: 'All at once' }, expected: 'Expected in €', guaranteed: 'Guaranteed in €', paidIn: 'Paid in so far in €', paidInHint: 'You find all this in your yearly statement',
    whenCancel: 'When can you cancel?', cancel: { unknown: 'Not sure', 'any-time': 'Any time', term: 'At the end of a term' },
    termEnd: 'Current term ends on', notice: 'Notice', countedIn: 'Counted in', units: { days: 'Days', weeks: 'Weeks', months: 'Months' },
    renewal: 'Then it runs on for (months)', renewalHint: '0 if you can cancel any time after that', remind: 'Remind you before it renews?', remindNo: 'No, let it run', remindYes: 'Yes, ask me first',
    who: 'Who or what is it for?', number: 'Contract or customer number', since: 'Since', reach: 'How to reach them',
    contact: { person: 'Contact person', email: 'Email', phone: 'Phone', website: 'Website', address: 'Address' }, notes: 'Notes',
    delete: 'Delete contract', deleteSure: 'Tap again to delete for good',
  },
  problems: {
    notANumber: (label: string, value: string) => `${label}: “${value}” is not a number.`,
    needTerm: 'Please add when the term ends, or choose “Not sure”.',
    needLoan: 'A loan needs the amount borrowed, the interest rate and the start.',
    needName: 'Please add a name.',
    labels: { notice: 'Notice', renewal: 'Renewal', borrowed: 'Amount borrowed', rate: 'Interest rate', paidIn: 'Paid in so far', expected: 'Expected payout', guaranteed: 'Guaranteed', cost: 'Cost' },
  },

  add: {
    kinds: { running: ['Something I use', 'Phone, power, insurance'], loan: ['Something I owe', 'Mortgage, car loan'], saving: ['Something I’m saving for', 'Pension, life insurance'] },
    step: (n: number, of: number) => `Question ${n} of ${of}`,
    what: 'What is it?', call: 'What do you call it?', withWhom: 'Who is it with?', payIn: 'What do you pay in?', cost: 'What does it cost?',
    details: { running: 'When can you cancel?', loan: 'How does the loan run?', saving: 'When does it pay out?' },
    many: 'Pick as many as you like.', unsure: 'Not sure? Leave it empty, you can add it later.', next: 'Next',
    saved: 'That’s it.', savedText: 'We’ll speak up when it matters.', see: 'See it', another: 'Add another',
  },

  household: {
    people: 'People', things: 'Things', access: { login: 'Has a login', invited: 'Invited', none: 'No login needed' },
    addMember: 'Add someone or something', download: 'Download all data', show: 'Show them', rename: 'Rename', newName: 'New name', cancel: 'Cancel',
    toThing: 'Make this a thing', toPerson: 'Make this a person',
    sendLink: (name: string) => `Send this link to ${name}. It works once, for seven days.`, inviteLink: 'Invite link', copyLink: 'Copy the link', newLink: 'Make a new invite link',
    invite: (name: string) => `Invite ${name}`, cancelInvite: 'Cancel invite', removeSure: 'Tap again to remove. Contracts stay.',
    whatName: 'What’s the name?', which: 'Person or thing?', whichText: 'People can be invited afterwards. They don’t need a login.', person: 'Person', thing: 'Thing',
    noContracts: 'No contracts yet',
    own: (n: number, name: string, sum: string) => `${count(n, 'contract')}${name && ` just for ${name}`}${sum && `, ${sum} a month`}.`,
    shared: (n: number) => `${count(n, 'shared contract')}.`,
  },

  login: {
    welcome: 'Welcome to Pacts.', welcomeText: 'Create the first login. You can invite others later.', text: 'All your contracts, and quiet until one needs you.',
    firstName: 'Your first name', username: 'Username', password: 'Password', tenChars: 'At least 10 characters', code: 'Setup code', codeHint: 'The SETUP_CODE this server was started with',
    start: 'Start', signIn: 'Sign in', join: 'Join', joinText: 'Choose a username and password to join the household.',
    shortPassword: 'Please use at least 10 characters for the password.', badUsername: 'Usernames can have letters, numbers and . _ @ -',
    change: 'Change password', current: 'Current password', new: 'New password', short: 'Please use at least 10 characters.', changed: 'Your password is changed. Your other devices need to sign in again.', doneTitle: 'Done.', backToHousehold: 'Back to Household',
  },
};
export type Messages = typeof en;
