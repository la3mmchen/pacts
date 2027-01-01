// Reads documents from Paperless-ngx. Paperless owns them: Pacts only remembers their numbers and never changes anything there.
import { z } from 'zod';
import { HttpError } from './errors.ts';
import { matcher } from './matching.ts';

export interface Doc {
  id: number;
  url: string;
  title: string | null; // null: not known, see `state`
  created: string | null;
  type: string | null;
  from: string | null;
  state: 'ok' | 'missing' | 'unknown'; // missing: deleted, or the token may not see it. unknown: Paperless did not answer
}

/** Where documents come from: everything of a sender, or everything with a tag. */
export interface SourceRef {
  type: 'sender' | 'tag';
  id: number;
}
export interface Source extends SourceRef {
  url: string; // the list in Paperless
  name: string | null; // null: not known, see `state`
  count: number | null;
  state: Doc['state'];
}

const TIMEOUT = 8000;
const PAGE = 100;
const SUGGESTIONS = 15;
const NEWEST = 3; // shown of a source
const SOURCES = 5; // found for a search, of each type
const FEW = 5; // as many documents are quickly added one by one
const FIELDS = 'fields=id,title,created,correspondent,document_type,tags';
const LISTS = { sender: 'correspondents', tag: 'tags' } as const;
const HAS = { sender: 'correspondent__id__in', tag: 'tags__id__all' } as const;
const HAS_NOT = { sender: 'correspondent__id__none', tag: 'tags__id__none' } as const;
const pageOf = <T extends z.ZodType>(item: T) => z.object({ next: z.string().nullish(), results: z.array(item) });
const rawSchema = z.object({ id: z.number(), title: z.string(), created: z.string().nullish(), correspondent: z.number().nullish(), document_type: z.number().nullish(), tags: z.array(z.number()).nullish() });
const namedSchema = z.object({ id: z.number(), name: z.string() });
type Raw = z.infer<typeof rawSchema>;
type Named = { company: string; name: string };
const isSame = (a: SourceRef) => (b: SourceRef) => a.type === b.type && a.id === b.id;
const isFrom = (doc: Raw) => ({ type, id }: SourceRef) => (type === 'sender' ? doc.correspondent === id : Boolean(doc.tags?.includes(id)));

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
  /** Leaves out what comes with a source anyway. */
  const notFrom = (sources: SourceRef[]) =>
    (['sender', 'tag'] as const).map((type) => [HAS_NOT[type], sources.filter((s) => s.type === type).map((s) => s.id).join(',')]).filter(([, ids]) => ids).map(([filter, ids]) => `&${filter}=${ids}`).join('');
  const find = async (query: string, sources: SourceRef[]) =>
    named((await get(`/documents/?query=${encodeURIComponent(query)}${notFrom(sources)}&${FIELDS}&page_size=50`, pageOf(rawSchema))).results);

  const sourceOf = ({ type, id }: SourceRef, state: Doc['state'], name: string | null = null, count: number | null = null): Source =>
    ({ type, id, url: `${open}/documents?${HAS[type]}=${id}&sort=created&reverse=1`, name, count, state });
  /** Asks for the sources by number, each with its newest documents. */
  async function read(refs: SourceRef[]) {
    const names = async (type: SourceRef['type']) => {
      const ids = refs.filter((r) => r.type === type).map((r) => r.id);
      return new Map(ids.length ? (await all(`/${LISTS[type]}/?id__in=${ids.join(',')}`, namedSchema)).map((n) => [n.id, n.name]) : []);
    };
    const [sender, tag, lists] = await Promise.all([
      names('sender'), names('tag'),
      Promise.all(refs.map(({ type, id }) => get(`/documents/?${HAS[type]}=${id}&ordering=-created&${FIELDS}&page_size=${NEWEST}`, pageOf(rawSchema).extend({ count: z.number() })))),
    ]);
    const sources = refs.map((ref, i) => {
      const name = { sender, tag }[ref.type].get(ref.id);
      return name === undefined ? sourceOf(ref, 'missing') : sourceOf(ref, 'ok', name, lists[i].count);
    });
    return { sources, docs: lists.flatMap((list) => list.results) };
  }
  /** What could be a source of a contract: its tag, and every sender that is its company. Most documents first. */
  async function fitting(contract: Named, tag: string | null, people: string[]): Promise<Source[]> {
    const { ask, isSender } = matcher(contract.company, contract.name, people);
    const [tags, senders] = await Promise.all([tag ? all(`/tags/?name__iexact=${encodeURIComponent(tag)}`, namedSchema) : [], ask.length ? all('/correspondents/', namedSchema) : []]);
    const refs: SourceRef[] = [
      ...tags.filter((found) => found.name.toLowerCase() === tag!.toLowerCase()).map(({ id }) => ({ type: 'tag' as const, id })),
      ...senders.filter((found) => isSender(found.name)).map(({ id }) => ({ type: 'sender' as const, id })),
    ];
    return (await read(refs)).sources.sort((a, b) => Number(b.type === 'tag') - Number(a.type === 'tag') || b.count! - a.count!);
  }

  return {
    /** These sources with their newest documents. Never fails, like `documents`. */
    async sources(refs: SourceRef[]): Promise<{ sources: Source[]; newest: Doc[] }> {
      try {
        const { sources, docs } = await read(refs);
        const newest = (await named([...new Map(docs.map((d) => [d.id, d])).values()])).sort(newestFirst).slice(0, NEWEST);
        return { sources, newest };
      } catch {
        return { sources: refs.map((ref) => sourceOf(ref, 'unknown')), newest: [] };
      }
    },
    /** Senders and tags to choose from: by name, or without a text what fits the contract. */
    async findSources(text: string, contract: Named, { tag = null, people = [], without = [] }: { tag?: string | null; people?: string[]; without?: SourceRef[] } = {}): Promise<Source[]> {
      const byName = async (type: SourceRef['type']) => (await get(`/${LISTS[type]}/?name__icontains=${encodeURIComponent(text)}&page_size=${SOURCES}`, pageOf(namedSchema))).results.slice(0, SOURCES).map(({ id }) => ({ type, id }));
      const found = text ? (await read((await Promise.all([byName('sender'), byName('tag')])).flat())).sources : await fitting(contract, tag, people);
      return found.filter((s) => !without.some(isSame(s)));
    },
    /**
     * The one source worth asking about, if there is any. The tag says for sure which contract it means.
     * A sender has to have many documents, and no other contract may be with that company.
     */
    async offer(contract: Named, { tag = null, people = [], others = [], answered = [], taken = [] }: { tag?: string | null; people?: string[]; others?: Named[]; answered?: (SourceRef & { linked: boolean })[]; taken?: number[] } = {}): Promise<Source | null> {
      if (answered.some((a) => a.linked && a.type === 'tag')) return null;
      const open = (await fitting(contract, tag, people)).filter((s) => s.count && !answered.some(isSame(s)));
      const tagged = open.find((s) => s.type === 'tag');
      if (tagged && !answered.some((a) => a.linked)) return tagged;
      const rivals = others.map((other) => matcher(other.company, other.name, people));
      return open.find((s) => s.type === 'sender' && s.count! > FEW && !taken.includes(s.id) && !rivals.some((rival) => rival.isSender(s.name!))) ?? null;
    },
    /** The documents with these numbers, without those that come with a source. Never fails: without an answer, the links still work. */
    async documents(ids: number[], sources: SourceRef[] = []): Promise<Doc[]> {
      if (!ids.length) return [];
      const without = (id: number, state: Doc['state']): Doc => ({ id, url: urlOf(id), title: null, created: null, type: null, from: null, state });
      try {
        const raw = await all(`/documents/?id__in=${ids.join(',')}&${FIELDS}`, rawSchema);
        const covered = new Set(raw.filter((d) => sources.some(isFrom(d))).map((d) => d.id));
        const found = new Map((await named(raw)).map((d) => [d.id, d]));
        return ids.filter((id) => !covered.has(id)).map((id) => found.get(id) ?? without(id, 'missing')).sort(newestFirst);
      } catch {
        return ids.map((id) => without(id, 'unknown'));
      }
    },
    /** What someone typed: every word has to be there. The * also finds longer words, such as Stromvertrag for Strom. */
    search: async (text: string, sources: SourceRef[] = []) => {
      const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 10);
      return words.length ? (await find(words.map((word) => `${word.toLowerCase()}*`).join(' '), sources)).slice(0, SUGGESTIONS) : [];
    },
    /**
     * What may belong to a contract by its title and sender, best match first. Often that is nothing.
     * `others`: the other contracts. A document that fits one of them better is left out.
     * `sources`: what comes with them belongs to the contract already.
     */
    async suggest(contract: Named, { without = [], people = [], others = [], sources = [] }: { without?: number[]; people?: string[]; others?: Named[]; sources?: SourceRef[] } = {}): Promise<Doc[]> {
      const { ask, isSender, score, hasTopic } = matcher(contract.company, contract.name, people);
      if (!ask.length) return [];
      const senders = (await all('/correspondents/', namedSchema)).filter((c) => isSender(c.name)).map((c) => c.id);
      // Not the full-text search: it also finds every card statement that lists a payment to the company
      const filters = [...(senders.length ? [`correspondent__id__in=${senders.join(',')}`] : []), ...ask.map((part) => `title__icontains=${encodeURIComponent(part)}`)];
      const lists = await Promise.all(filters.map((filter) => get(`/documents/?${filter}${notFrom(sources)}&ordering=-created&${FIELDS}&page_size=${PAGE}`, pageOf(rawSchema))));
      const candidates = new Map(lists.flatMap((list) => list.results).filter((d) => !without.includes(d.id)).map((d) => [d.id, d]));
      const rivals = others.map((other) => matcher(other.company, other.name, people));
      return (await named([...candidates.values()]))
        .map((doc) => ({ doc, fits: score(doc.title!, doc.from) }))
        // A name that does not say what it is about, such as "MagentaMobil M", does not lose a bill to "Old mobile plan" for that alone
        .filter(({ doc, fits }) => fits > 0 && !rivals.some((rival) => rival.score(doc.title!, doc.from) > fits + Number(!hasTopic)))
        .sort((a, b) => b.fits - a.fits || newestFirst(a.doc, b.doc))
        .slice(0, SUGGESTIONS)
        .map(({ doc }) => doc);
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
