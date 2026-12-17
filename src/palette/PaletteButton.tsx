import { useTranslation } from 'react-i18next';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { Kbd } from '../ui';

/** The search in the title bar: where it is seen, with its shortcut. */
export default function PaletteButton({ onOpen, hotkey }: { onOpen: () => void; hotkey: string | null }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="titlebar__search" onClick={onOpen} aria-label={t('palette.title')} title={t('palette.placeholder')}>
      <MagnifyingGlass weight="bold" aria-hidden="true" />
      <span>{t('palette.button')}</span>
      {hotkey && <Kbd>{hotkey}</Kbd>}
    </button>
  );
}
