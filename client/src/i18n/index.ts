import { de, errors } from './de.ts';
import { en, type Messages } from './en.ts';

export type Language = 'en' | 'de';
const KEY = 'pacts-language';
const listeners = new Set<() => void>();

// Live bindings. Read them inside functions and components, never in a constant at the top of a file: that would keep the first language.
export let language: Language = 'en';
export let t: Messages = en;

export function setLanguage(next: Language) {
  language = next;
  t = next === 'de' ? de : en;
  for (const tell of listeners) tell();
}
/** For the root of the app, which draws everything again in the new language. */
export const watchLanguage = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

const show = (next: Language) => {
  setLanguage(next);
  document.documentElement.lang = next;
};
/** What was chosen on this device, or else what the browser speaks. */
export function startLanguage() {
  let chosen: string | null = null;
  try {
    chosen = localStorage.getItem(KEY);
  } catch { /* storage is blocked */ }
  show(/^de/i.test(chosen ?? navigator.language) ? 'de' : 'en');
}
export function chooseLanguage(next: Language) {
  try {
    localStorage.setItem(KEY, next);
  } catch { /* then it lasts until the page is closed */ }
  show(next);
}

/** The API speaks English. */
export function serverMessage(message: string): string {
  if (language === 'en') return message;
  const minutes = message.match(/^Too many attempts\. Try again in (\d+) minutes\.$/)?.[1];
  return minutes ? `Zu viele Versuche. Bitte warte ${minutes === '1' ? 'eine Minute' : `${minutes} Minuten`}.` : (errors[message] ?? `Das hat nicht geklappt (${message}).`);
}
