// The assistant's voice: the ones installed with Windows (they work offline,
// nothing is sent anywhere), through the webview's speech synthesis. The
// newest line takes the place of what is being said, unless that is urgent.
import { soundVolume } from '../sound/sounds';
import { assistantPrefs } from './prefs';

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/** Voices that speak the language ("pt" takes pt-BR and pt-PT), the app's own region first, local ones only. */
export function voicesFor(all: readonly SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice[] {
  const base = lang.slice(0, 2).toLowerCase();
  const home = base === 'pt' ? 'pt-br' : base === 'en' ? 'en-us' : '';
  const rank = (v: SpeechSynthesisVoice) => (v.lang.toLowerCase().replace('_', '-') === home ? 0 : 1);
  return all
    .filter((v) => v.localService !== false && v.lang.slice(0, 2).toLowerCase() === base)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** "Microsoft Maria - Portuguese (Brazil)" → "Maria". */
export const voiceLabel = (v: SpeechSynthesisVoice): string => v.name.replace(/^Microsoft\s+/i, '').replace(/\s+(Desktop|Mobile)?\s*-\s.*$/i, '').replace(/\s+Desktop$/i, '').trim();

/** The voices of this PC. Windows hands them over a moment after the start. */
export function listVoices(): SpeechSynthesisVoice[] {
  return synth()?.getVoices() ?? [];
}

export function onVoices(fn: () => void): () => void {
  const s = synth();
  if (!s) return () => undefined;
  s.addEventListener('voiceschanged', fn);
  return () => s.removeEventListener('voiceschanged', fn);
}

let urgentUntil = 0;

/** Says it now. `urgent` cuts in, and is not cut by the next ordinary line. */
export function speak(text: string, lang: string, options: { urgent?: boolean } = {}): void {
  const s = synth();
  const volume = soundVolume();
  if (!s || !text || volume <= 0) return;
  const now = Date.now();
  if (!options.urgent && s.speaking && now < urgentUntil) return;
  const prefs = assistantPrefs();
  const voices = voicesFor(s.getVoices(), lang);
  const voice = voices.find((v) => v.name === prefs.voiceName) ?? voices[0];
  // Another language's voice would read it as nonsense: better nothing.
  if (!voice) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = prefs.rate;
  u.volume = Math.min(1, volume * 1.4);
  urgentUntil = options.urgent ? now + 8000 : 0;
  s.speak(u);
}

export function hush(): void {
  urgentUntil = 0;
  synth()?.cancel();
}
