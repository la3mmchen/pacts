import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { LanguageButton } from './LanguageButton.tsx';

/** What is rarely needed. */
export function AccountLinks() {
  const { signOut } = useHousehold();
  return (
    <>
      <NavLink className="link" to="/household">{t.nav.household}</NavLink>
      <NavLink className="link" to="/password">{t.login.change}</NavLink>
      <LanguageButton />
      <button type="button" className="link" onClick={signOut}>{t.nav.signOut}</button>
    </>
  );
}

/** The same on wide screens, behind the name of who is signed in. */
export function Account() {
  const { me } = useHousehold();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const leave = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) close(); };
  return (
    <div className="account wide-only" ref={box} onKeyDown={escape}>
      <button type="button" className="link ink" ref={button} aria-expanded={open} aria-controls="account" onClick={() => setOpen(!open)}><span>{me.name}</span></button>
      {open && <div id="account" className="account-list" onClick={close}><AccountLinks /></div>}
    </div>
  );
}
