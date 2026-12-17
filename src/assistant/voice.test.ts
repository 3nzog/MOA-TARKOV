import { describe, expect, it } from 'vitest';
import { voiceLabel, voicesFor } from './voice';

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService }) as SpeechSynthesisVoice;
const ALL = [
  voice('Microsoft Zira - English (United States)', 'en-US'),
  voice('Microsoft Helia - Portuguese (Portugal)', 'pt-PT'),
  voice('Microsoft Maria - Portuguese (Brazil)', 'pt-BR'),
  voice('Microsoft Daniel - Portuguese (Brazil)', 'pt-BR'),
  voice('Google português do Brasil', 'pt-BR', false),
];

describe('voices', () => {
  it('speak the language of the app, from this PC only, Brazilian first', () => {
    expect(voicesFor(ALL, 'pt').map(voiceLabel)).toEqual(['Daniel', 'Maria', 'Helia']);
    expect(voicesFor(ALL, 'en').map(voiceLabel)).toEqual(['Zira']);
    expect(voicesFor(ALL, 'ja')).toEqual([]);
  });

  it('have short names', () => {
    expect(voiceLabel(voice('Microsoft David Desktop - English (United States)', 'en-US'))).toBe('David');
    expect(voiceLabel(voice('Eddy', 'en-US'))).toBe('Eddy');
  });
});
