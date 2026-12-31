import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { list } from './copy.ts';
import { useHousehold } from './household.tsx';

const LINKS = [['/', 'Now'], ['/ahead', 'What’s ahead'], ['/contracts', 'All contracts'], ['/household', 'Household'], ['/add', 'Add one']] as const;

export function Layout() {
  const { members, signOut, error, clearError } = useHousehold();
  const { pathname } = useLocation();
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    menu.current?.close();
    window.scrollTo(0, 0);
  }, [pathname]);
  const users = members.filter((m) => m.access === 'login').map((m) => m.name);
  const links = LINKS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => menu.current?.close()}>{label}</NavLink>);

  return (
    <>
      <header className="top">
        <NavLink to="/" className="brand">Pacts</NavLink>
        <nav className="top-links" aria-label="Main">{links}<button className="link quiet" onClick={signOut}>Sign out</button></nav>
        <button className="link ink menu-button" onClick={() => menu.current?.showModal()}>Menu</button>
      </header>
      <dialog ref={menu} className="menu" aria-label="Menu">
        <button className="link" onClick={() => menu.current?.close()}>Close</button>
        <nav aria-label="Main">{links}</nav>
        <div className="menu-foot"><span>{users.length > 1 ? `Shared by ${list(users)}` : `Signed in as ${users[0]}`}</span><button className="link" onClick={signOut}>Sign out</button></div>
      </dialog>
      {error && <div className="error" role="alert"><span>{error}</span><button className="link" onClick={clearError}>OK</button></div>}
      <Outlet />
    </>
  );
}
