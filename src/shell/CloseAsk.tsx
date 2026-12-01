// Closing the main window (the title bar's X, Alt+F4) asks first: closing ends
// every connection (party, linked PC, phone); minimized, the app waits in the
// tray and keeps them. The window's close is held in Rust (main.rs), which
// sends "main-close-asked" here.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { Button, Modal } from '../ui';

export const CLOSE_ASKED_EVENT = 'main-close-asked';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export default function CloseAsk() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!inTauri()) return;
    let unlisten: (() => void) | undefined;
    let alive = true;
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen(CLOSE_ASKED_EVENT, () => setOpen(true)))
      .then((u) => {
        if (alive) unlisten = u;
        else u();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  if (!open) return null;
  const cancel = () => setOpen(false);
  const toTray = () => {
    setOpen(false);
    void invoke('main_to_tray').catch(() => undefined);
  };
  const quit = () => void invoke('app_quit').catch(() => undefined);

  return (
    <Modal
      title={t('titlebar.closeAsk.title')}
      onClose={cancel}
      size="sm"
      footer={
        <>
          <Button variant="tertiary" onClick={cancel}>
            {t('titlebar.closeAsk.cancel')}
          </Button>
          <Button variant="danger" onClick={quit}>
            {t('titlebar.closeAsk.quit')}
          </Button>
          <Button variant="primary" autoFocus onClick={toTray}>
            {t('titlebar.closeAsk.tray')}
          </Button>
        </>
      }
    >
      <p>{t('titlebar.closeAsk.body')}</p>
    </Modal>
  );
}
