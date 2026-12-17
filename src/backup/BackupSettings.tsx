// Settings → General: the copies of the player's progress.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DownloadSimple, UploadSimple } from '@phosphor-icons/react';
import { Button, HelpTip, SectionLabel, Select } from '../ui';
import { listCopies, openFile, readCopy, saveToFile, type Backup, type StoredCopy } from './backup';
import { isToday } from './useBackups';
import RestoreDialog from './RestoreDialog';

export default function BackupSettings({ version }: { version: string | null }) {
  const { t, i18n } = useTranslation();
  const [copies, setCopies] = useState<StoredCopy[] | null>(null);
  const [picked, setPicked] = useState<Backup | null>(null);
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    listCopies()
      .then((c) => alive && setCopies(c))
      .catch(() => alive && setCopies([]));
    return () => {
      alive = false;
    };
  }, []);

  const day = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const hour = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const failed = (e: unknown) => {
    console.warn('[backup]', e);
    setSaid({ text: t('backup.failed'), bad: true });
  };
  const show = (b: Backup | null | undefined) => {
    if (b === undefined) return; // gave up choosing
    if (b) setPicked(b);
    else setSaid({ text: t('backup.notACopy'), bad: true });
  };
  const newest = copies?.[0];

  return (
    <>
      <SectionLabel>{t('backup.title')}</SectionLabel>
      <div className="settings-row">
        <div className="settings-row__text">
          <span>{t('backup.auto')}</span>
          <HelpTip>{t('backup.autoHint')}</HelpTip>
          {copies && (
            <span className="settings-row__hint">
              {!newest
                ? t('backup.noneYet')
                : isToday(newest.at)
                  ? t('backup.lastToday', { time: hour.format(newest.at) })
                  : t('backup.last', { when: day.format(newest.at) })}
            </span>
          )}
        </div>
        {!!copies?.length && (
          <div className="settings-row__control">
            <Select
              aria-label={t('backup.goBack')}
              value=""
              onChange={(e) => {
                setSaid(null);
                readCopy(e.target.value).then(show).catch(failed);
              }}
            >
              <option value="" disabled>
                {t('backup.goBack')}
              </option>
              {copies.map((c) => (
                <option key={c.name} value={c.name}>
                  {day.format(c.at)}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      <div className="modal-actions">
        <Button
          icon={<DownloadSimple />}
          onClick={() => {
            setSaid(null);
            saveToFile(version, t('backup.save'))
              .then((ok) => ok && setSaid({ text: t('backup.saved') }))
              .catch(failed);
          }}
        >
          {t('backup.save')}
        </Button>
        <Button
          variant="tertiary"
          icon={<UploadSimple />}
          onClick={() => {
            setSaid(null);
            openFile(t('backup.open')).then(show).catch(failed);
          }}
        >
          {t('backup.open')}
        </Button>
      </div>
      {said && <p className={said.bad ? 'settings-err' : 'settings-ok'}>{said.text}</p>}
      {picked && <RestoreDialog copy={picked} version={version} onClose={() => setPicked(null)} />}
    </>
  );
}
