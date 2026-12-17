// Settings → Assistant: opening by itself, the strip over the map and the
// voice (which of the PC's voices, how fast, a test).
import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SpeakerHigh } from '@phosphor-icons/react';
import { useSoundPrefs } from '../sound/sounds';
import { Button, HelpTip, SectionLabel, Select, Slider, Toggle } from '../ui';
import { RATE_MAX, RATE_MIN, setAssistantPrefs, useAssistantPrefs } from './prefs';
import { listVoices, onVoices, speak, voiceLabel, voicesFor } from './voice';

const voiceNames = (): string => listVoices().map((v) => v.name).join('\n');

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <span>{label}</span>
        {hint && <HelpTip>{hint}</HelpTip>}
      </div>
      {children}
    </div>
  );
}

export default function AssistantSettings() {
  const { t, i18n } = useTranslation();
  const prefs = useAssistantPrefs();
  const { volume } = useSoundPrefs();
  // Windows hands its voices over a moment after the app starts.
  useSyncExternalStore(onVoices, voiceNames, () => '');
  const voices = voicesFor(listVoices(), i18n.language);
  const [tested, setTested] = useState(false);
  const missing = voices.length === 0;

  return (
    <>
      <SectionLabel>{t('assistant.settings.title')}</SectionLabel>
      <Row label={t('assistant.settings.auto')} hint={t('assistant.settings.autoHint')}>
        <Toggle checked={prefs.auto} onChange={(auto) => setAssistantPrefs({ auto })} label={t('assistant.settings.auto')} />
      </Row>
      <Row label={t('assistant.settings.strip')} hint={t('assistant.settings.stripHint')}>
        <Toggle checked={prefs.strip} onChange={(strip) => setAssistantPrefs({ strip })} label={t('assistant.settings.strip')} />
      </Row>

      <SectionLabel>{t('assistant.settings.voiceTitle')}</SectionLabel>
      <Row label={t('assistant.settings.voice')} hint={t('assistant.settings.voiceHint')}>
        <Toggle checked={prefs.voice && !missing} disabled={missing} onChange={(voice) => setAssistantPrefs({ voice })} label={t('assistant.settings.voice')} />
      </Row>
      {missing ? (
        <p className="settings-row__hint">{t('assistant.settings.noVoice')}</p>
      ) : (
        <>
          {voices.length > 1 && (
            <Row label={t('assistant.settings.which')}>
              <div className="settings-row__control">
                <Select
                  aria-label={t('assistant.settings.which')}
                  value={prefs.voiceName ?? ''}
                  onChange={(e) => setAssistantPrefs({ voiceName: e.target.value || null })}
                >
                  <option value="">{t('assistant.settings.automatic')}</option>
                  {voices.map((v) => (
                    <option key={v.name} value={v.name}>
                      {voiceLabel(v)}
                    </option>
                  ))}
                </Select>
              </div>
            </Row>
          )}
          <Row label={t('assistant.settings.rate')}>
            <div className="settings-row__control">
              <Slider
                label={t('assistant.settings.rate')}
                min={RATE_MIN}
                max={RATE_MAX}
                step={0.1}
                value={prefs.rate}
                onChange={(rate) => setAssistantPrefs({ rate: Math.round(rate * 10) / 10 })}
                valueText={`${prefs.rate.toFixed(1)}×`}
              />
            </div>
          </Row>
          <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
            <Button
              size="sm"
              icon={<SpeakerHigh weight="bold" />}
              onClick={() => {
                setTested(true);
                speak(t('assistant.settings.testLine'), i18n.language, { urgent: true });
              }}
            >
              {t('assistant.settings.test')}
            </Button>
          </div>
          {tested && volume <= 0 && <p className="settings-err">{t('assistant.settings.noSound')}</p>}
        </>
      )}
    </>
  );
}
