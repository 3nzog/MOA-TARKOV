// Settings → updates: who of the group is on which version (the group's
// database, src/net/cloud.ts): online now or when last seen, and whether each
// one runs the newest version on GitHub.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowsClockwise, CheckCircle, Warning } from '@phosphor-icons/react';
import { IconButton } from '../ui';
import { fetchRoster, type RosterRow } from '../net/cloud';
import { useRelativeTime } from '../hooks/useRelativeTime';
import '../link/link.css';

export default function CloudRoster() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchRoster()
      .then((r) => {
        if (!alive) return;
        setRows(r);
        setFailed(false);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [nonce]);

  return (
    <div className="cloud-roster">
      <div className="cloud-roster__head">
        <strong>{t('cloud.roster.title')}</strong>
        <IconButton size="sm" icon={<ArrowsClockwise />} label={t('cloud.roster.refresh')} onClick={() => setNonce((n) => n + 1)} />
      </div>
      {failed ? (
        <p className="muted">{t('cloud.roster.failed')}</p>
      ) : rows === null ? (
        <p className="muted">{t('cloud.roster.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="muted">{t('cloud.roster.empty')}</p>
      ) : (
        <ul>
          {rows.map((r, i) => (
            <Row key={`${r.pcName}-${i}`} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ r }: { r: RosterRow }) {
  const { t } = useTranslation();
  const seen = useRelativeTime(r.lastSeen ? Date.parse(r.lastSeen) : null);
  return (
    <li className={r.online ? 'is-online' : ''}>
      <span className="cloud-roster__dot" aria-hidden="true" />
      <span className="cloud-roster__who">
        <strong>{r.playerName}</strong>
        <small>
          {r.pcName}
          {r.role ? ` · ${t(`cloud.roster.role.${r.role}`)}` : ''}
        </small>
      </span>
      <span className="cloud-roster__ver mono">
        v{r.appVersion}
        {r.commit ? ` · ${r.commit.slice(0, 7)}` : ''}
      </span>
      <span className={`cloud-roster__state${r.upToDate ? ' is-ok' : ' is-old'}`}>
        {r.upToDate ? <CheckCircle weight="fill" /> : <Warning weight="fill" />}
        {r.upToDate ? t('cloud.roster.upToDate') : t('cloud.roster.behind')}
      </span>
      <span className="muted cloud-roster__seen">{r.online ? t('cloud.roster.online') : seen}</span>
    </li>
  );
}
