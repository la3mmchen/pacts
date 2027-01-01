import { Link } from 'react-router';
import { ChangeList } from '../ChangeList.tsx';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';

export function Changes() {
  const { changes } = useHousehold();
  return (
    <main className="page">
      <Link className="link" to="/">{t.nav.now}</Link>
      <h1>{t.changes.title}</h1>
      {changes.length ? <ChangeList changes={changes} /> : <p className="muted">{t.changes.none}</p>}
    </main>
  );
}
