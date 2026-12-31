// Reads documents from Paperless-ngx. Paperless owns them: Pacts only remembers their numbers and never changes anything there.
import { z } from 'zod';
import { HttpError } from './errors.ts';

export interface Doc {
  id: number;
  url: string;
  title: string | null; // null: not known, see `state`
  created: string | null;
  type: string | null;
  from: string | null;
  state: 'ok' | 'missing' | 'unknown'; // missing: deleted, or the token may not see it. unknown: Paperless did not answer
}

const TIMEOUT = 8000;
const PAGE = 100;
const SUGGESTIONS = 15;
const FIELDS = 'fields=id,title,created,correspondent,document_type';
const pageOf = <T extends z.ZodType>(item: T) => z.object({ next: z.string().nullish(), results: z.array(item) });
const rawSchema = z.object({ id: z.number(), title: z.string(), created: z.string().nullish(), correspondent: z.number().nullish(), document_type: z.number().nullish() });
const namedSchema = z.object({ id: z.number(), name: z.string() });
type Raw = z.infer<typeof rawSchema>;

// Words that are in too many documents to say anything
const COMMON = new Set(['gmbh', 'mbh', 'ohg', 'kgaa', 'und', 'and', 'the', 'der', 'die', 'das', 'für', 'von', 'mit', 'not']);
export const wordsOf = (text: string) => [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u))].filter((word) => word.length > 2 && !COMMON.has(word)).slice(0, 10);
// Words that are in the names of many contracts, so they do not tell which one it is
const VAGUE = new Set(('plus premium basic basis standard classic komfort comfort family familie privat private abo abonnement subscription membership mitgliedschaft '
  + 'vertrag verträge contract tarif plan paket service services versicherung versicherungen versicherungs insurance bank deutschland germany deutsche deutscher '
  + 'europe group gruppe company holding international online digital').split(' '));

/**
 * What a document has to mention to belong to a contract: every word of one of these groups.
 * That is the company, or one telling word of the name. "Plus" in "Disney Plus" or the name of a person says nothing.
 */
export function clues(company: string, name: string, people: string[] = []): string[][] {
  const ignored = new Set(people.flatMap(wordsOf));
  const telling = (words: string[]) => words.filter((word) => !VAGUE.has(word) && !ignored.has(word));
  const [ofCompany, ofName] = [wordsOf(company), wordsOf(name)];
  const known = telling(ofCompany).slice(0, 2);
  const sender = known.length ? known : ofCompany.length > 1 ? ofCompany.slice(0, 2) : []; // "Deutsche Bank"
  const topics = telling(ofName);
  const shared = topics.filter((word) => ofCompany.includes(word)); // of "Netflix Duo" by Netflix, only "Netflix" counts
  const groups = [...(sender.length ? [sender] : []), ...(shared.length ? shared : topics).map((word) => [word])];
  const all = groups.length ? groups : [[...ofName, ...ofCompany].slice(0, 3)].filter((words) => words.length);
  return all.filter((words, i) => all.findIndex((other) => other.join() === words.join()) === i);
}
/** Whether a title or sender has this word, also inside a longer one: "haftpflicht" in "Privathaftpflicht". */
const mentions = (text: string, word: string) =>
  text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w === word || (word.length > 3 && w.startsWith(word)) || (word.length > 4 && w.includes(word)));

export function createPaperless({ url, publicUrl, token }: { url?: string; publicUrl?: string; token?: string }) {
  if (!url || !token) return null;
  const clean = (value: string) => {
    if (!/^https?:$/.test(URL.parse(value)?.protocol ?? '')) throw new Error('PAPERLESS_URL and PAPERLESS_PUBLIC_URL have to start with http:// or https://');
    return value.replace(/\/+$/, '');
  };
  const base = clean(url);
  const open = clean(publicUrl || url);

  async function get<T extends z.ZodType>(path: string, schema: T): Promise<z.infer<T>> {
    let reason: string;
    try {
      // A redirect means there is a login page in front, and the token should not follow it.
      const res = await fetch(`${base}/api${path}`, { headers: { Authorization: `Token ${token}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
      if (res.ok) return schema.parse(await res.json());
      reason = `status ${res.status}`;
    } catch (error) {
      reason = error instanceof z.ZodError ? 'unexpected answer' : ((error as Error & { cause?: { code?: string } }).cause?.code ?? (error as Error).message);
    }
    console.error(`[paperless] ${path.split('?')[0]}: ${reason}`);
    throw new HttpError(502, 'Paperless can’t be reached right now.');
  }
  async function all<T extends z.ZodType>(path: string, item: T): Promise<z.infer<T>[]> {
    const found: z.infer<T>[] = [];
    for (let page = 1; page <= 100; page++) {
      const { results, next } = await get(`${path}${path.includes('?') ? '&' : '?'}page_size=${PAGE}&page=${page}`, pageOf(item));
      found.push(...(results as z.infer<T>[]));
      if (!next) break;
    }
    return found;
  }

  const urlOf = (id: number) => `${open}/documents/${id}/details`;
  async function named(raw: Raw[]): Promise<Doc[]> {
    const names = async (path: string, ids: (number | null | undefined)[]) => {
      const wanted = [...new Set(ids.filter((id) => id != null))];
      return new Map(wanted.length ? (await all(`/${path}/?id__in=${wanted.join(',')}`, namedSchema)).map((n) => [n.id, n.name]) : []);
    };
    const [from, types] = await Promise.all([names('correspondents', raw.map((d) => d.correspondent)), names('document_types', raw.map((d) => d.document_type))]);
    return raw.map((d) => ({ id: d.id, url: urlOf(d.id), title: d.title, created: d.created?.slice(0, 10) ?? null, type: types.get(d.document_type!) ?? null, from: from.get(d.correspondent!) ?? null, state: 'ok' }));
  }
  const newestFirst = (a: Doc, b: Doc) => (b.created ?? '').localeCompare(a.created ?? '');
  const find = async (query: string) =>
    named((await get(`/documents/?query=${encodeURIComponent(query)}&${FIELDS}&page_size=50`, pageOf(rawSchema))).results);

  return {
    /** The documents with these numbers. Never fails: without an answer, the links still work. */
    async documents(ids: number[]): Promise<Doc[]> {
      if (!ids.length) return [];
      const without = (id: number, state: Doc['state']): Doc => ({ id, url: urlOf(id), title: null, created: null, type: null, from: null, state });
      try {
        const found = new Map((await named(await all(`/documents/?id__in=${ids.join(',')}&${FIELDS}`, rawSchema))).map((d) => [d.id, d]));
        return ids.map((id) => found.get(id) ?? without(id, 'missing')).sort(newestFirst);
      } catch {
        return ids.map((id) => without(id, 'unknown'));
      }
    },
    /** What someone typed: every word has to be there. The * also finds longer words, such as Stromvertrag for Strom. */
    search: async (text: string) => {
      const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 10);
      return words.length ? (await find(words.map((word) => `${word.toLowerCase()}*`).join(' '))).slice(0, SUGGESTIONS) : [];
    },
    /** What may belong to a contract, best match in title and sender first. `sure`: only with a match there. */
    async suggest(company: string, name: string, { without = [], people = [], sure = false }: { without?: number[]; people?: string[]; sure?: boolean } = {}): Promise<Doc[]> {
      const groups = clues(company, name, people);
      if (!groups.length) return [];
      const words = wordsOf(`${company} ${name}`);
      const about = (d: Doc) => `${d.title} ${d.from ?? ''}`;
      const score = (d: Doc) => words.filter((word) => mentions(about(d), word)).length;
      const query = groups.map((group) => group.map((word) => (word.length > 3 ? `${word}*` : word)).join(' AND ')).map((part) => (groups.length > 1 && part.includes(' AND ') ? `(${part})` : part)).join(' OR ');
      const found = (await find(query)).filter((d) => !without.includes(d.id) && (!sure || groups.some((group) => group.every((word) => mentions(about(d), word)))));
      return found.sort((a, b) => score(b) - score(a) || newestFirst(a, b)).slice(0, SUGGESTIONS);
    },
    /** The numbers of all documents with one of these tags. */
    async byTag(tags: string[]): Promise<Map<string, number[]>> {
      const known = new Map((await all('/tags/', namedSchema)).map((t) => [t.name.toLowerCase(), t.id]));
      const found = new Map<string, number[]>();
      for (const tag of new Set(tags)) {
        const id = known.get(tag.toLowerCase());
        if (id) found.set(tag, (await all(`/documents/?tags__id__all=${id}&fields=id`, z.object({ id: z.number() }))).map((d) => d.id));
      }
      return found;
    },
  };
}
export type Paperless = NonNullable<ReturnType<typeof createPaperless>>;

export const paperlessFromEnv = () =>
  createPaperless({ url: process.env.PAPERLESS_URL?.trim(), publicUrl: process.env.PAPERLESS_PUBLIC_URL?.trim(), token: process.env.PAPERLESS_API_TOKEN?.trim() });
