import { NavLink } from 'react-router';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { LanguageButton } from './LanguageButton.tsx';
import { Popover } from './Popover.tsx';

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
  return <Popover name="account" className="wide-only" face={<span>{me.name}</span>}><AccountLinks /></Popover>;
}
