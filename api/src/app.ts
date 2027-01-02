import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { addressBlock, createAuth, LoginLimiter, sameText, SESSION_DAYS, type User } from './auth.ts';
import { changesOf } from './changes.ts';
import { addDays, today as realToday } from './dates.ts';
import type { Db } from './db.ts';
import { HttpError } from './errors.ts';
import { cancellationLetter, eventsOf, paymentLetter, SNOOZE_DAYS, tasksOf, viewOf } from './overview.ts';
import type { Paperless } from './paperless.ts';
import { createStore } from './store.ts';
import { choiceSchema, contractSchema, credentialsSchema, memberSchema, newContractSchema, removedPricesSchema, runs, statementSchema } from './types.ts';

const COOKIE = 'pacts_session';
const userId = (res: Response) => (res.locals.user as User).id;
const id = (req: Request) => z.coerce.number().int().positive().parse(req.params.id);
const sessionToken = (req: Request) => req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

interface Options {
  secureCookie?: boolean; // true when served over HTTPS
  proxyHops?: number; // reverse proxies in front, needed for the real client address
  setupCode?: string; // if set, creating the first login needs it
  paperless?: Paperless | null; // null: not used
  today?: () => string;
}

export function createApp(db: Db, { secureCookie = false, proxyHops = 0, setupCode = '', paperless = null, today = realToday }: Options = {}) {
  const app = express();
  const auth = createAuth(db);
  const store = createStore(db);
  const limiter = new LoginLimiter();
  const linked = (contractId: number) => store.sources(contractId).filter((s) => s.linked).map(({ type, id }) => ({ type, id }));
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie, path: '/' } as const;

  app.set('trust proxy', proxyHops);
  app.use(helmet());
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Browsers may only call the API from the page it belongs to.
  app.use((req, _res, next) => {
    const { origin, host } = req.headers;
    if (origin && URL.parse(origin)?.host !== host) throw new HttpError(403, 'Origin not allowed');
    next();
  });
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req, res) => void res.json({ ok: true }));

  // --- Login ---
  const signIn = (res: Response, userId: number) => {
    res.cookie(COOKIE, auth.startSession(userId), { ...cookie, maxAge: SESSION_DAYS * 864e5 });
    res.json({ ok: true });
  };
  /** Runs a check of something secret. Too many wrong answers from one address have to wait. */
  const guarded = async (req: Request, res: Response, wrong: string, check: () => unknown) => {
    const ip = addressBlock(req.ip ?? '');
    const wait = limiter.retryAfter(ip);
    if (wait) {
      res.setHeader('Retry-After', wait);
      throw new HttpError(429, `Too many attempts. Try again in ${Math.ceil(wait / 60)} minutes.`);
    }
    limiter.fail(ip); // counted before checking, so parallel guesses do not slip through
    const result = await check();
    if (!result) throw new HttpError(403, wrong);
    limiter.forgive(ip);
    return result;
  };
  app.get('/api/auth/status', (req, res) => void res.json({ setupNeeded: !auth.hasUsers(), setupCodeNeeded: Boolean(setupCode), signedIn: Boolean(auth.userOf(sessionToken(req))) }));
  app.post('/api/auth/setup', async (req, res) => {
    const body = credentialsSchema.extend({ name: memberSchema.shape.name, code: z.string().max(200).default('') }).parse(req.body);
    if (auth.hasUsers()) throw new HttpError(409, 'Pacts is already set up');
    if (setupCode) await guarded(req, res, 'Wrong setup code', () => sameText(body.code.trim(), setupCode));
    signIn(res, await auth.setup(body.name, body.username, body.password));
  });
  app.post('/api/auth/login', async (req, res) => {
    const body = z.object({ username: z.string().trim().toLowerCase().max(60), password: z.string().max(200) }).parse(req.body);
    signIn(res, (await guarded(req, res, 'Wrong username or password', () => auth.login(body.username, body.password))) as number);
  });
  app.post('/api/auth/logout', (req, res) => {
    const token = sessionToken(req);
    if (token) auth.endSession(token);
    res.clearCookie(COOKIE, cookie).json({ ok: true });
  });
  app.get('/api/auth/invite/:token', (req, res) => void res.json({ name: auth.inviteName(req.params.token) }));
  app.post('/api/auth/invite/:token', async (req, res) => {
    const { username, password } = credentialsSchema.parse(req.body);
    signIn(res, await auth.acceptInvite(req.params.token, username, password));
  });

  // --- Everything below needs a login ---
  app.use('/api', (req, res, next) => {
    const user = auth.userOf(sessionToken(req));
    if (!user) throw new HttpError(401, 'Please sign in');
    res.locals.user = user;
    next();
  });

  app.post('/api/password', async (req, res) => {
    const body = z.object({ current: z.string().max(200), next: credentialsSchema.shape.password }).parse(req.body);
    const user = res.locals.user as User;
    await guarded(req, res, 'Your current password is not right', () => auth.changePassword(user.id, body.current, body.next, sessionToken(req)!));
    res.json({ ok: true });
  });

  /** The whole household in one go. It is small, and the app always works on one consistent picture. */
  app.get('/api/state', (_req, res) => {
    const now = today();
    const contracts = store.contracts().map((c) => viewOf(c, now));
    const decisions = store.decisions();
    const tasks = tasksOf(contracts, decisions, now);
    res.json({ today: now, me: res.locals.user, paperless: Boolean(paperless), members: store.members(), contracts, tasks, events: eventsOf(contracts, tasks, decisions, now), changes: changesOf(store.changes(), userId(res)) });
  });
  app.get('/api/export', (_req, res) => {
    res.attachment(`pacts-${today()}.json`).json({ exportedAt: new Date().toISOString(), version: 1, members: store.members(), contracts: store.contracts().map((c) => ({ ...c, documentIds: store.documentIds(c.id), documentSources: linked(c.id), paperlessTag: store.paperlessTag(c.id) })) });
  });

  app.post('/api/contracts', (req, res) => void res.status(201).json({ id: store.addContract(newContractSchema.parse(req.body), userId(res)) }));
  app.patch('/api/contracts/:id', (req, res) => {
    const { id: contractId, status: _status, endsOn: _endsOn, ...current } = store.contract(id(req));
    const next = contractSchema.partial().parse(req.body);
    const { removedPrices } = removedPricesSchema.parse(req.body);
    store.updateContract(contractId, contractSchema.parse({ ...current, ...next }), today(), userId(res), removedPrices);
    if (next.kind) store.confirmKind(contractId);
    res.json({ ok: true });
  });
  app.delete('/api/contracts/:id', (req, res) => {
    store.deleteContract(store.contract(id(req)).id, userId(res));
    res.json({ ok: true });
  });

  /** Nothing to change: what is stored is still right. */
  app.post('/api/contracts/:id/checked', (req, res) => {
    store.check(store.contract(id(req)).id, userId(res));
    res.json({ ok: true });
  });

  /** The kinds Pacts guessed are all right as they are now. */
  app.post('/api/kinds/confirm', (_req, res) => {
    store.confirmKind(null);
    res.json({ ok: true });
  });

  app.post('/api/contracts/:id/statements', (req, res) => {
    const contract = store.contract(id(req));
    if (runs(contract)) throw new HttpError(400, 'Only loans and savings have statements');
    const statement = statementSchema.parse(req.body);
    if (statement.date > today()) throw new HttpError(400, 'A statement cannot be in the future');
    store.addStatement(contract.id, statement, userId(res));
    res.status(201).json({ ok: true });
  });
  app.delete('/api/contracts/:id/statements/:statementId', (req, res) => {
    store.deleteStatement(store.contract(id(req)).id, z.coerce.number().int().positive().parse(req.params.statementId), userId(res));
    res.json({ ok: true });
  });

  app.post('/api/contracts/:id/decisions', (req, res) => {
    const { choice } = choiceSchema.parse(req.body);
    const contract = viewOf(store.contract(id(req)), today());
    if (contract.status !== 'active') throw new HttpError(409, 'This contract is already cancelled');
    const open = store.decisions().find((d) => d.contractId === contract.id && d.choice === 'cancel');
    if (choice === 'cancel' && open) return void res.json({ ok: true }); // already started, so one undo is enough
    if (choice === 'sent' && !open) throw new HttpError(409, 'Cancel it first');
    store.decide({
      contractId: contract.id,
      userId: userId(res),
      choice,
      // "Sent" belongs to the cancellation, even if the next deadline has moved on since.
      deadline: choice === 'sent' ? open!.deadline : (contract.deadline?.cancelBy ?? contract.loan?.fixedUntil ?? null),
      endsOn: choice === 'sent' ? open!.endsOn : (contract.deadline?.endsOn ?? null),
      until: choice === 'later' ? addDays(today(), SNOOZE_DAYS) : null,
    });
    res.status(201).json({ ok: true });
  });
  app.delete('/api/contracts/:id/decisions/latest', (req, res) => {
    store.undo(store.contract(id(req)).id);
    res.json({ ok: true });
  });
  app.get('/api/contracts/:id/letter', (req, res) => {
    const contract = store.contract(id(req));
    const open = store.decisions().find((d) => d.contractId === contract.id);
    res.json({ text: cancellationLetter(contract, open?.endsOn ?? null, (res.locals.user as User).name, today()) });
  });
  app.get('/api/contracts/:id/payment-letter', (req, res) => {
    const text = paymentLetter(viewOf(store.contract(id(req)), today()), (res.locals.user as User).name, today());
    if (!text) throw new HttpError(404, 'Usage or price is missing');
    res.json({ text });
  });

  // --- Documents in Paperless ---
  const documents = () => {
    if (!paperless) throw new HttpError(404, 'Paperless is not connected');
    return paperless;
  };
  const documentId = (req: Request) => z.coerce.number().int().positive().max(2 ** 31 - 1).parse(req.params.documentId);
  app.get('/api/contracts/:id/documents', async (req, res) => {
    const contract = store.contract(id(req));
    res.json(await documents().documents(store.documentIds(contract.id), linked(contract.id)));
  });
  const people = () => store.members().map((m) => m.name);
  const others = (contractId: number) => store.contracts().filter((c) => c.id !== contractId);
  /** What may belong to a contract, without what was turned down. Cancelled contracts still have their documents. */
  const suggested = (contract: { id: number; company: string; name: string }, without: number[] = []) => documents().suggest(contract, {
    without: [...without, ...store.rejectedIds(contract.id)], people: people(), others: others(contract.id), sources: linked(contract.id),
  });
  /** Without a search text: what may belong to this contract. */
  app.get('/api/contracts/:id/documents/search', async (req, res) => {
    const contract = store.contract(id(req));
    const q = z.string().trim().max(200).default('').parse(req.query.q);
    res.json(await (q ? documents().search(q, linked(contract.id)) : suggested(contract)));
  });
  /** What the contract's page offers by itself: only what is not linked yet. */
  app.get('/api/contracts/:id/documents/suggested', async (req, res) => {
    const contract = store.contract(id(req));
    res.json(await suggested(contract, store.documentIds(contract.id)));
  });
  app.put('/api/contracts/:id/documents/:documentId/rejected', (req, res) => {
    store.rejectDocument(store.contract(id(req)).id, documentId(req));
    res.json({ ok: true });
  });
  app.put('/api/contracts/:id/documents/:documentId', async (req, res) => {
    const contract = store.contract(id(req));
    const [doc] = await documents().documents([documentId(req)]);
    if (doc.state === 'unknown') throw new HttpError(502, 'Paperless can’t be reached right now.');
    if (doc.state === 'missing') throw new HttpError(404, 'Paperless does not have this document');
    store.linkDocument(contract.id, doc.id, userId(res));
    res.json({ ok: true });
  });
  app.delete('/api/contracts/:id/documents/:documentId', (req, res) => {
    store.unlinkDocument(store.contract(id(req)).id, documentId(req), userId(res));
    res.json({ ok: true });
  });

  // --- Senders and tags in Paperless, whose documents all belong to a contract ---
  const source = (req: Request) => z.object({ type: z.enum(['sender', 'tag']), id: z.coerce.number().int().positive().max(2 ** 31 - 1) }).parse({ type: req.params.type, id: req.params.sourceId });
  app.get('/api/contracts/:id/sources', async (req, res) => {
    const contract = store.contract(id(req));
    res.json({ ...(await documents().sources(linked(contract.id))), tag: store.paperlessTag(contract.id) });
  });
  /** The name of the contract's own tag. Paperless allows 128 characters. */
  app.put('/api/contracts/:id/tag', (req, res) => {
    const { tag } = z.object({ tag: z.string().trim().max(128) }).parse(req.body);
    store.setPaperlessTag(store.contract(id(req)).id, tag, userId(res));
    res.json({ ok: true });
  });
  /** Without a search text: what fits this contract. */
  app.get('/api/contracts/:id/sources/search', async (req, res) => {
    const contract = store.contract(id(req));
    const q = z.string().trim().max(200).default('').parse(req.query.q);
    res.json(await documents().findSources(q, contract, { tag: store.paperlessTag(contract.id), people: people(), without: linked(contract.id) }));
  });
  /** What the contract's page asks about by itself: one or none. */
  app.get('/api/contracts/:id/sources/offered', async (req, res) => {
    const contract = store.contract(id(req));
    const offer = await documents().offer(contract, {
      tag: store.paperlessTag(contract.id), people: people(), others: others(contract.id), answered: store.sources(contract.id), taken: store.takenSenders(contract.id),
    });
    res.json(offer ? [offer] : []);
  });
  app.put('/api/contracts/:id/sources/:type/:sourceId/rejected', (req, res) => {
    store.rejectSource(store.contract(id(req)).id, source(req));
    res.json({ ok: true });
  });
  app.put('/api/contracts/:id/sources/:type/:sourceId', async (req, res) => {
    const contract = store.contract(id(req));
    const { sources: [found] } = await documents().sources([source(req)]);
    if (found.state === 'unknown') throw new HttpError(502, 'Paperless can’t be reached right now.');
    if (found.state === 'missing') throw new HttpError(404, 'Paperless does not have this sender or tag');
    store.linkSource(contract.id, found, userId(res));
    res.json({ ok: true });
  });
  app.delete('/api/contracts/:id/sources/:type/:sourceId', (req, res) => {
    store.unlinkSource(store.contract(id(req)).id, source(req), userId(res));
    res.json({ ok: true });
  });

  app.post('/api/members', (req, res) => {
    const { name, kind } = memberSchema.parse(req.body);
    res.status(201).json({ id: store.addMember(name, kind) });
  });
  app.patch('/api/members/:id', (req, res) => {
    store.updateMember(id(req), memberSchema.partial().parse(req.body));
    res.json({ ok: true });
  });
  app.delete('/api/members/:id', (req, res) => {
    store.deleteMember(id(req));
    res.json({ ok: true });
  });
  app.post('/api/members/:id/invite', (req, res) => {
    const member = store.member(id(req));
    if (member.kind !== 'person' || member.access === 'login') throw new HttpError(409, 'Only people without a login can be invited');
    res.status(201).json({ token: auth.invite(member.id) });
  });
  app.delete('/api/members/:id/invite', (req, res) => {
    auth.cancelInvite(id(req));
    res.json({ ok: true });
  });

  app.use((_req, _res) => {
    throw new HttpError(404, 'Not found');
  });
  app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) {
      const [issue] = error.issues;
      return void res.status(400).json({ error: `${issue.path.join('.') || 'Input'}: ${issue.message}` });
    }
    const status = typeof error?.status === 'number' ? error.status : 500;
    const meant = error instanceof HttpError; // its message is written for people
    if (status >= 500 && !meant) console.error(error);
    res.status(status).json({ error: status >= 500 && !meant ? 'Something went wrong' : error.message });
  });
  return app;
}
