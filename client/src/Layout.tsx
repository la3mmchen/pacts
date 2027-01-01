import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { list } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { LanguageButton } from './LanguageButton.tsx';
import { Lately } from './Lately.tsx';
import { Marked } from './Marked.tsx';
import { usePlace } from './place.ts';
import { Quote } from './Quote.tsx';
import { SearchBox } from './SearchBox.tsx';

export function Layout() {
  const { me, members, error, clearError, signOut } = useHousehold();
  const { pathname } = useLocation();
  const menu = useRef<HTMLDialogElement>(null);
  const open = () => menu.current?.showModal();
  const close = () => menu.current?.close();
  useEffect(() => close(), [pathname]);
  usePlace();
  const users = members.filter((m) => m.access === 'login').map((m) => m.name);
  const pages = [['/', t.nav.now], ['/contracts', t.nav.contracts], ['/overview', t.nav.overview]];
  const links = pages.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} onClick={close}>{label}</NavLink>);
  const add = (className: string) => <Link className={`solid ${className}`} to="/add" aria-label={t.addOne} onClick={close}>+ {t.nav.add}</Link>;

  // Places first, then tools. Narrow screens have room for the start page, the search, the latest changes and the menu.
  return (
    <>
      <header className="top">
        <Link to="/" className="brand wide-only">Pacts</Link>
        <NavLink to="/" end className="home narrow-only">{t.nav.now}</NavLink>
        <nav className="top-links wide-only" aria-label={t.nav.main}>{links}</nav>
        <div className="top-quote"><Quote /></div>
        <SearchBox />
        {add('wide-only')}
        <Marked />
        <Lately />
        <button className="link ink account wide-only" aria-haspopup="dialog" onClick={open}><span>{me.name}</span></button>
        <button className="link ink narrow-only" aria-haspopup="dialog" onClick={open}>{t.nav.menu}</button>
      </header>
      <dialog ref={menu} className="menu" aria-label={t.nav.menu}>
        <button className="link" onClick={close}>{t.nav.close}</button>
        <nav aria-label={t.nav.main}>{links}{add('')}</nav>
        <div className="menu-foot">
          <span>{users.length > 1 ? t.nav.sharedBy(list(users)) : t.nav.signedInAs(users[0])}</span>
          <div className="choices-row" onClick={close}>
            <NavLink className="link" to="/household">{t.nav.household}</NavLink>
            <NavLink className="link" to="/password">{t.login.change}</NavLink>
            <LanguageButton />
            <button type="button" className="link" onClick={signOut}>{t.nav.signOut}</button>
          </div>
        </div>
      </dialog>
      {error && <div className="error" role="alert"><span>{error}</span><button className="link" onClick={clearError}>OK</button></div>}
      <Outlet />
    </>
  );
}
