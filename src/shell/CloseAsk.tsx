// Closing the main window (the title bar's X, Alt+F4) asks first: closing ends
// every connection (party, linked PC, phone); minimized, the app waits in the
// tray and keeps them. The window's close is held in Rust (main.rs), which
// sends "main-close-asked" here and puts the window in the tray when this page
// does not answer (it crashed).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { Button, Modal } from '../ui';
import { closeChoice, setCloseChoice, type CloseChoice } from '../app/closeChoice';

export const CLOSE_ASKED_EVENT = 'main-close-asked';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const ask = (command: string) => void invoke(command).catch(() => undefined);
const close = (how: Exclude<CloseChoice, 'ask'>) => ask(how === 'tray' ? 'main_to_tray' : 'app_quit');

export default function CloseAsk() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    if (!inTauri()) return;
    let unlisten: (() => void) | undefined;
    let alive = true;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen(CLOSE_ASKED_EVENT, () => {
          ask('close_heard');
          const choice = closeChoice();
          if (choice !== 'ask') return close(choice);
          setRemember(false);
          setOpen(true);
        }),
      )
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
  const choose = (how: Exclude<CloseChoice, 'ask'>) => {
    if (remember) setCloseChoice(how);
    setOpen(false);
    close(how);
  };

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
          <Button variant="danger" onClick={() => choose('quit')}>
            {t('titlebar.closeAsk.quit')}
          </Button>
          <Button variant="primary" autoFocus onClick={() => choose('tray')}>
            {t('titlebar.closeAsk.tray')}
          </Button>
        </>
      }
    >
      <p>{t('titlebar.closeAsk.body')}</p>
      <label className="close-ask__remember">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        {t('titlebar.closeAsk.remember')}
      </label>
    </Modal>
  );
}
