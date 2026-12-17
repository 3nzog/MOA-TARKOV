// "Go back to this copy?" What it has next to what is here now.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Modal } from '../ui';
import { contentsOf, makeBackup, nothingIn, restore, type Backup, type BackupContents } from './backup';
import './backup.css';

const PARTS = ['quests', 'stations', 'items', 'keys'] as const;

function Contents({ label, c }: { label: string; c: BackupContents }) {
  const { t } = useTranslation();
  return (
    <div className="backup-contents">
      <span className="backup-contents__label">{label}</span>
      {nothingIn(c) ? (
        <span className="muted">{t('backup.nothing')}</span>
      ) : (
        <>
          {PARTS.filter((k) => c[k] > 0).map((k) => (
            <Chip key={k} size="sm">
              {t(`wipe.turn.${k}`, { count: c[k] })}
            </Chip>
          ))}
          {c.raids > 0 && <Chip size="sm">{t('backup.raids', { count: c.raids })}</Chip>}
        </>
      )}
    </div>
  );
}

interface Props {
  copy: Backup;
  version: string | null;
  /** The app started with nothing and found this one by itself. */
  found?: boolean;
  onClose: () => void;
}

export default function RestoreDialog({ copy, version, found, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [here] = useState(() => contentsOf(makeBackup(version)));
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeStyle: 'short' }).format(copy.at);
  const go = () => {
    setBusy(true);
    setFailed(false);
    restore(copy, version).catch((e) => {
      console.warn('[backup] not restored:', e);
      setBusy(false);
      setFailed(true);
    });
  };
  return (
    <Modal
      title={t(found ? 'backup.found.title' : 'backup.restore.title')}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose} disabled={busy}>
            {t(found ? 'backup.found.no' : 'common.cancel')}
          </Button>
          <Button variant="primary" onClick={go} loading={busy}>
            {t(found ? 'backup.found.yes' : 'backup.restore.yes')}
          </Button>
        </>
      }
    >
      <p>{t(found ? 'backup.found.body' : 'backup.restore.body', { when })}</p>
      <Contents label={t('backup.restore.inCopy')} c={contentsOf(copy)} />
      {!found && <Contents label={t('backup.restore.now')} c={here} />}
      {!nothingIn(here) && <p className="muted">{t('backup.restore.kept')}</p>}
      {failed && <p className="settings-err">{t('backup.failed')}</p>}
    </Modal>
  );
}
