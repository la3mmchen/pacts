import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { list } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { LanguageButton } from './LanguageButton.tsx';
import { SearchBox } from './SearchBox.tsx';

export function Layout() {
  const { members, signOut, error, clearError } = useHousehold();
  const { pathname } = useLocation();
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    menu.current?.close();
    window.scrollTo(0, 0);
  }, [pathname]);
  const users = members.filter((m) => m.access === 'login').map((m) => m.name);
  const pages = [['/', t.nav.now], ['/ahead', t.nav.ahead], ['/contracts', t.allContracts], ['/overview', t.nav.overview], ['/household', t.nav.household], ['/add', t.addOne]];
  const links = pages.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => menu.current?.close()}>{label}</NavLink>);

  return (
    <>
      <header className="top">
        <NavLink to="/" className="brand">Pacts</NavLink>
        <SearchBox />
        <nav className="top-links" aria-label={t.nav.main}>{links}<LanguageButton /><button className="link quiet" onClick={signOut}>{t.nav.signOut}</button></nav>
        <button className="link ink menu-button" onClick={() => menu.current?.showModal()}>{t.nav.menu}</button>
      </header>
      <dialog ref={menu} className="menu" aria-label={t.nav.menu}>
        <button className="link" onClick={() => menu.current?.close()}>{t.nav.close}</button>
        <nav aria-label={t.nav.main}>{links}</nav>
        <div className="menu-foot"><span>{users.length > 1 ? t.nav.sharedBy(list(users)) : t.nav.signedInAs(users[0])}</span><LanguageButton /><button className="link" onClick={signOut}>{t.nav.signOut}</button></div>
      </dialog>
      {error && <div className="error" role="alert"><span>{error}</span><button className="link" onClick={clearError}>OK</button></div>}
      <Outlet />
    </>
  );
}
