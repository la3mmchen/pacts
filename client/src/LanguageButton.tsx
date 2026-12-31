import { chooseLanguage, language, t } from './i18n/index.ts';

/** Applies to this device only, so everyone can have their own. */
export function LanguageButton() {
  const other = language === 'en' ? 'de' : 'en';
  return <button type="button" className="link quiet" lang={other} onClick={() => chooseLanguage(other)}>{t.switchTo}</button>;
}
