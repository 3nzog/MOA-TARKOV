import { describe, expect, it } from 'vitest';
import i18next from 'i18next';
import { loadTexts, withPluralForms, type Lang } from './index';
import en from './locales/en.json';

async function say(lang: Lang) {
  const i = i18next.createInstance();
  await i.init({ lng: lang, fallbackLng: 'en', resources: { en: { translation: en }, [lang]: { translation: (await loadTexts(lang))! } } });
  return (key: string, count: number) => i.t(key, { count });
}

describe('counting', () => {
  it('zero in Portuguese is plural', async () => {
    const t = await say('pt');
    expect(t('wipe.turn.quests', 0)).toBe('0 missões');
    expect(t('wipe.turn.quests', 1)).toBe('1 missão');
    expect(t('wipe.turn.quests', 2)).toBe('2 missões');
  });

  it('Russian never falls back to English, whatever the number', async () => {
    const t = await say('ru');
    const keys: string[] = [];
    const walk = (o: object, at: string) => {
      for (const [k, v] of Object.entries(o)) {
        if (v && typeof v === 'object') walk(v, `${at}${k}.`);
        else if (k.endsWith('_other')) keys.push(`${at}${k.slice(0, -6)}`);
      }
    };
    walk(en, '');
    expect(keys.length).toBeGreaterThan(30);
    const inEnglish = i18next.createInstance();
    await inEnglish.init({ lng: 'en', resources: { en: { translation: en } } });
    for (const key of keys) {
      // Two that are the same in both languages would be no proof; none is.
      for (const n of [0, 1, 2, 5, 11, 21, 22]) expect(t(key, n), `${key} ${n}`).not.toBe(inEnglish.t(key, { count: n }));
    }
  });

  it('a form the file has is kept', () => {
    expect(withPluralForms({ a_one: '1', a_other: 'n', a_few: 'f', b: { c_other: 'x' } }, ['few', 'many'])).toEqual({
      a_one: '1',
      a_other: 'n',
      a_few: 'f',
      a_many: 'n',
      b: { c_other: 'x', c_few: 'x', c_many: 'x' },
    });
  });
});
