import { useEffect, useState } from 'react';
import { CheckCircle, Info, WarningCircle, XCircle, X } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import IconButton from './IconButton';
import { readingTime, type ToastItem } from './useToasts';

const ICONS = {
  info: Info,
  success: CheckCircle,
  warn: WarningCircle,
  error: XCircle,
} as const;

interface ToastProps {
  toast: ToastItem;
  /** Stable (useToasts): a new one restarts the time. */
  onDismiss: (key: string) => void;
}

function Toast({ toast, onDismiss }: ToastProps) {
  const { t } = useTranslation();
  const { key, message, variant, said } = toast;
  // The pointer over it (being read) or the window hidden in the tray (nobody
  // to read it): it stays.
  const [over, setOver] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const held = over || hidden;
  useEffect(() => {
    if (held) return;
    const id = setTimeout(() => onDismiss(key), readingTime(message, variant));
    return () => clearTimeout(id);
  }, [held, key, message, variant, said, onDismiss]);

  const Icon = ICONS[variant];
  return (
    <div
      className={`ui-toast ui-toast--${variant}`}
      role={variant === 'error' ? 'alert' : undefined}
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
    >
      <span className="ui-toast__icon"><Icon weight="fill" /></span>
      <span className="ui-toast__msg">{message}</span>
      <IconButton icon={<X weight="bold" />} label={t('common.dismiss')} size="sm" onClick={() => onDismiss(key)} />
    </div>
  );
}

export interface ToastsProps {
  toasts: readonly ToastItem[];
  onDismiss: (key: string) => void;
}

/** The corner where the app talks. Always there, so screen readers hear each one. */
export default function Toasts({ toasts, onDismiss }: ToastsProps) {
  return (
    <div className="ui-toasts" role="status">
      {toasts.map((x) => (
        <Toast key={x.key} toast={x} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
