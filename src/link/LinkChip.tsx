// Title-bar chip: which PC this one shows, or how many PCs show this one. On
// the extra screen it is always there, saying why it is not linked when it is
// not (looking, nobody answered, another version, refused, paused): a screen
// that silently shows nothing was impossible to troubleshoot.
import { useTranslation } from 'react-i18next';
import { Desktop } from '@phosphor-icons/react';
import { useLink } from './useLink';
import './link.css';

export default function LinkChip({ onOpen }: { onOpen?: () => void }) {
  const { t } = useTranslation();
  const link = useLink();
  const c = link.client;
  let label: string | null = null;
  let tone: 'on' | 'wait' | 'off' = 'on';
  const name = c?.name ?? link.prefs.target?.name ?? c?.host ?? '';
  // Only for a 2-PC setup: a link in progress, a game PC linked before, or a
  // PC without the game set to be a screen by hand. One PC with the game and
  // the panel together never sees this chip.
  const twoPcs = !!link.prefs.target || (link.prefs.mode === 'screen' && link.hasGame === false);
  if ((c && c.state !== 'off') || (link.role === 'screen' && twoPcs)) {
    if (link.paused) {
      label = t('link.chip.paused');
      tone = 'off';
    } else if (!c || c.state === 'off') {
      label = t('link.chip.searching');
      tone = 'wait';
    } else if (c.state === 'linked') label = t('link.chip.showing', { name });
    else if (c.state === 'pending') {
      label = t('link.chip.confirm', { code: c.code });
      tone = 'wait';
    } else if (c.state === 'no-answer') {
      label = t('link.chip.noAnswer');
      tone = 'wait';
    } else if (c.state === 'version') {
      label = t('link.chip.version');
      tone = 'off';
    } else if (c.state === 'refused') {
      label = t('link.chip.refused');
      tone = 'off';
    } else {
      label = t('link.chip.reconnecting', { name });
      tone = 'wait';
    }
  } else if (link.host?.hosting && link.host.connected.length > 0) {
    label = t('link.chip.linked', { count: link.host.connected.length });
  }
  if (!label || link.role === 'off' && !link.paused) return null;
  return (
    <button type="button" className={`link-chip link-chip--${tone}`} onClick={onOpen} title={label}>
      <Desktop weight={tone === 'on' ? 'fill' : 'regular'} />
      <span>{label}</span>
    </button>
  );
}
