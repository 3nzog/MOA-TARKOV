// Ballistics: search a gun (or a caliber, or a cartridge) and see every
// cartridge it fires — damage, penetration, armor damage, fragmentation,
// speed, how it does against each armor class, and the flea price — plus a
// penetration × damage chart. A screenshot of the flea market's ammo list
// opens it on the cartridges that were on screen.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, CheckCircle, Crown, CurrencyCircleDollar, LockSimple, MagnifyingGlass, Trash, X } from '@phosphor-icons/react';
import { Button, dialogOpen, HelpTip, IconButton, Input, Segmented, Spinner, Toggle } from '../ui';
import { loadLocale, loadPrices, type Price } from '../prices/usePriceScan';
import { itemIcon } from '../gunsmith/data';
import { useTraderLevels } from '../gunsmith/availability';
import { ammoFor, bestValue, caliberLabel, classEffect, EFFECT_TINTS, loadAmmoData, rankOwned, roundPrice, search, type ValuePick, type AmmoData, type AmmoStats, type Names, type SearchHit } from './data';
import { accessFrom, buyable, screenStatus, useScreenBuyStatus, type Buyable } from './buyable';
import '../gunsmith/gunsmith.css';
import './ballistics.css';

type SortKey = 'name' | 'd' | 'p' | 'a' | 'f' | 'v' | 'price';

const CLASSES = [1, 2, 3, 4, 5, 6] as const;

const totalDamage = (a: AmmoStats) => (a.d ?? 0) * (a.n ?? 1);

export interface BallisticsPanelProps {
  onClose: () => void;
  /** Cartridges read from the last screenshot (flea market ammo list). */
  fromScreen?: string[] | null;
  /** One cartridge to open on (picked in the search): its caliber, the round lit. */
  focusId?: string | null;
  onFocusHandled?: () => void;
  /** Forgets the cartridges read from screenshots. */
  onClearScreen?: () => void;
  /** Your level (null: not set), for the loyalty levels and the flea it opens. */
  playerLevel?: number | null;
  /** A quest done (some trader offers open with one). */
  taskDone?: (id: string) => boolean;
  taskName?: (id: string) => string | null;
}

type BuyFilter = 'all' | 'can' | 'cannot';

export default function BallisticsPanel({ onClose, fromScreen, focusId, onFocusHandled, onClearScreen, playerLevel = null, taskDone, taskName }: BallisticsPanelProps) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<AmmoData | null>(null);
  const [names, setNames] = useState<Names | null>(null);
  const [prices, setPrices] = useState<Record<string, Price>>({});
  const [traders, setTraders] = useState<Record<string, string>>({});
  // Your loyalty levels, when you set them (Gunsmith / planner); else all open.
  const saved = useTraderLevels();
  const levels = saved.set ? saved.levels : null;
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<SearchHit | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'p', desc: true });
  const [hideTracers, setHideTracers] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [buyFilter, setBuyFilter] = useState<BuyFilter>('all');
  // What the market screenshots said (COMPRAR / FECHADO), still fresh.
  const screenSaid = useScreenBuyStatus();
  /** Armor class of the target, for the best-value pick. */
  const [target, setTarget] = useState(4);

  useEffect(() => {
    let alive = true;
    const lang = i18n.language.split('-')[0];
    void Promise.all([loadAmmoData(), loadLocale(lang), loadPrices()]).then(([d, l, p]) => {
      if (!alive) return;
      setData(d);
      setNames(l.items as Names);
      setTraders(l.traders);
      setPrices(p);
    });
    return () => {
      alive = false;
    };
  }, [i18n.language]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !dialogOpen() && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // A screenshot picks its caliber (the one most of its cartridges share).
  const seen = useMemo(() => new Set(fromScreen ?? []), [fromScreen]);
  useEffect(() => {
    if (!data || !names || !fromScreen?.length) return;
    const counts = new Map<string, number>();
    for (const id of fromScreen) {
      const c = data.ammo[id]?.c;
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    const cal = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (cal) setPick({ kind: 'caliber', id: cal, label: caliberLabel(cal, data, names) });
  }, [data, names, fromScreen]);

  useEffect(() => {
    if (!focusId || !data || !names) return;
    if (data.ammo[focusId]) {
      setPick({ kind: 'ammo', id: focusId, label: names[focusId]?.[0] ?? focusId });
      setBuyFilter('all');
      setHideTracers(false);
      setHover(focusId);
    }
    onFocusHandled?.();
  }, [focusId, data, names, onFocusHandled]);
  const lit = pick?.kind === 'ammo' ? pick.id : null;
  useEffect(() => {
    if (lit) document.getElementById(`bl-${lit}`)?.scrollIntoView({ block: 'center' });
  }, [lit]);

  const hits = useMemo(() => (data && names ? search(query, data, names) : []), [query, data, names]);

  const name = (id: string) => names?.[id]?.[0] ?? id;
  const short = (id: string) => names?.[id]?.[1] ?? name(id);
  const priceInfo = (id: string) => roundPrice(prices[id], levels);

  // Can you buy each cartridge now: your levels (or the estimate from your
  // level), the quests, the flea; a market screenshot overrides.
  const buyOf = useMemo(() => {
    const out = new Map<string, Buyable>();
    if (!data) return out;
    const access = accessFrom(data, saved, playerLevel, taskDone ?? null);
    const said = screenStatus(screenSaid);
    for (const id of Object.keys(data.ammo)) out.set(id, buyable(id, data, prices[id], access, said[id]));
    return out;
  }, [data, saved, playerLevel, taskDone, prices, screenSaid]);

  const rows = useMemo(() => {
    if (!data || !pick) return [];
    const canBuy = (id: string) => buyOf.get(id)?.can ?? true;
    const list = ammoFor(pick, data).filter(
      (id) => (!hideTracers || !data.ammo[id].t) && (buyFilter === 'all' || canBuy(id) === (buyFilter === 'can')),
    );
    const val = (id: string): number | string => {
      const a = data.ammo[id];
      switch (sort.key) {
        case 'name':
          return names?.[id]?.[0] ?? id;
        case 'd':
          return totalDamage(a);
        case 'price':
          return roundPrice(prices[id], levels).price;
        default:
          return a[sort.key] ?? 0;
      }
    };
    return list.sort((x, y) => {
      // What you can buy first; then the chosen column.
      const g = Number(canBuy(y)) - Number(canBuy(x));
      if (g !== 0) return g;
      const a = val(x);
      const b = val(y);
      const c = typeof a === 'string' ? a.localeCompare(String(b)) : a - (b as number);
      return sort.desc ? -c : c;
    });
  }, [data, pick, sort, hideTracers, names, prices, levels, buyFilter, buyOf]);

  // Best value against the target's armor: among the list, and among the
  // cartridges on the market screenshot when there is one.
  const value = useMemo(() => {
    if (!data) return null;
    // Only what you can buy now counts.
    const priceOf = (id: string) => {
      const b = buyOf.get(id);
      return b?.can && b.via ? b.via.price : 0;
    };
    const onScreen = rows.filter((id) => seen.has(id));
    return {
      all: bestValue(rows, data, priceOf, target),
      screen: onScreen.length > 0 ? bestValue(onScreen, data, priceOf, target).through : null,
    };
  }, [data, rows, target, seen, buyOf]);
  const bestId = value?.all.through?.id ?? null;
  // How many of the pick's cartridges you can buy and how many not (tracers filter aside).
  const buyCount = useMemo(() => {
    const all = data && pick ? ammoFor(pick, data).filter((id) => !hideTracers || !data.ammo[id].t) : [];
    const can = all.filter((id) => buyOf.get(id)?.can ?? true).length;
    return { can, cannot: all.length - can };
  }, [data, pick, hideTracers, buyOf]);
  const firstLocked = buyFilter === 'all' ? rows.findIndex((id) => buyOf.get(id)?.can === false) : -1;
  const whyText = (b: Buyable): string => {
    const w = b.why;
    if (!w) return '';
    switch (w.kind) {
      case 'loyalty':
        return t('ballistics.buy.why.loyalty', { trader: traders[w.trader] ?? '', n: w.level });
      case 'quest':
        return t('ballistics.buy.why.quest', { trader: traders[w.trader] ?? '', quest: taskName?.(w.task) ?? '?' });
      case 'flea':
        return t('ballistics.buy.why.flea', { n: w.level });
      case 'noFlea':
        return t('ballistics.buy.why.noFlea');
      case 'notSold':
        return t('ballistics.buy.why.notSold');
      default:
        return t('ballistics.buy.why.screen');
    }
  };
  // The cartridges you have (your screenshots), best first against the target's armour.
  const owned = useMemo(() => (data && fromScreen?.length ? rankOwned(fromScreen, data, target) : []), [data, fromScreen, target]);

  const choose = (h: SearchHit) => {
    setPick(h);
    setQuery('');
  };

  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'name' }));
  const th = (key: SortKey, label: string, title?: string) => (
    <th
      className={`bl-sort${sort.key === key ? ' is-on' : ''}`}
      onClick={() => sortBy(key)}
      title={title}
      aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
    >
      {label}
      {sort.key === key && (sort.desc ? ' ▾' : ' ▴')}
    </th>
  );

  const weapon = pick?.kind === 'weapon' ? pick.id : null;
  const caliber = data && pick ? (pick.kind === 'caliber' ? pick.id : pick.kind === 'weapon' ? data.weapons[pick.id]?.c : data.ammo[pick.id]?.c) : null;

  return (
    <div className="gs bl" role="dialog" aria-label={t('ballistics.title')}>
      <header className="gs-top">
        <div className="gs-title">
          <h2>{t('ballistics.title')}</h2>
          <span className="gs-sub">{t('ballistics.subtitle')}</span>
        </div>
        <div className="bl-search">
          <Input
            uiSize="sm"
            autoFocus
            value={query}
            placeholder={t('ballistics.search')}
            aria-label={t('ballistics.search')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && hits[0] && choose(hits[0])}
            icon={<MagnifyingGlass />}
          />
          {query && hits.length > 0 && (
            <ul className="bl-hits" role="listbox">
              {hits.map((h) => (
                <li key={`${h.kind}:${h.id}`}>
                  <button type="button" onClick={() => choose(h)}>
                    {h.kind !== 'caliber' ? <img className="gs-img" src={itemIcon(h.id)} alt="" loading="lazy" /> : <span className="bl-cal-badge">{h.label}</span>}
                    <span className="bl-hit-name">{h.kind === 'caliber' ? t('ballistics.allOfCaliber') : h.label}</span>
                    <span className="bl-hit-kind">{t(`ballistics.kind.${h.kind}`)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {query && data && hits.length === 0 && <div className="bl-hits bl-hits--empty">{t('ballistics.noHits')}</div>}
        </div>
        <IconButton size="sm" icon={<X />} label={t('common.close')} onClick={onClose} />
      </header>

      {!data || !names ? (
        <div className="gs-loading">
          <Spinner />
        </div>
      ) : !pick ? (
        <div className="bl-empty">
          <MagnifyingGlass size={36} />
          <p>{t('ballistics.empty')}</p>
          <p className="gs-hint">
            <Camera /> {t('ballistics.screenHint')}
          </p>
        </div>
      ) : (
        <div className="bl-body">
          <div className="bl-head">
            {weapon && <img className="gs-img gs-img--big bl-weapon" src={itemIcon(weapon)} alt="" />}
            <div>
              <div className="bl-pick">{pick.kind === 'weapon' ? pick.label : caliber ? caliberLabel(caliber, data, names) : pick.label}</div>
              <div className="gs-sub">
                {caliber && pick.kind === 'weapon' && <>{caliberLabel(caliber, data, names)} · </>}
                {t('ballistics.count', { count: rows.length })}
                {seen.size > 0 && rows.some((id) => seen.has(id)) && (
                  <span className="bl-seen-note">
                    {' · '}
                    <Camera /> {t('ballistics.fromScreen', { count: rows.filter((id) => seen.has(id)).length })}
                  </span>
                )}
              </div>
            </div>
            <div className="bl-buy-filter">
              <Segmented
                options={[
                  { id: 'all', label: t('ballistics.buy.all') },
                  { id: 'can', label: t('ballistics.buy.can', { count: buyCount.can }) },
                  { id: 'cannot', label: t('ballistics.buy.cannot', { count: buyCount.cannot }) },
                ]}
                value={buyFilter}
                onChange={(id) => setBuyFilter(id as BuyFilter)}
              />
              <HelpTip>{t('ballistics.buy.help')}</HelpTip>
            </div>
            <label className="bl-toggle">
              <Toggle checked={hideTracers} onChange={setHideTracers} size="sm" label={t('ballistics.hideTracers')} />
              {t('ballistics.hideTracers')}
            </label>
          </div>

          {value && (
            <div className="bl-value">
              <span className="bl-value__label">
                <CurrencyCircleDollar weight="fill" /> {t('ballistics.value.title')}
              </span>
              <Segmented
                options={VALUE_CLASSES.map((c) => ({ id: String(c), label: String(c) }))}
                value={String(target)}
                onChange={(id) => setTarget(Number(id))}
              />
              <HelpTip>{t('ballistics.value.help')}</HelpTip>
              <div className="bl-value__picks">
                {value.all.through ? (
                  <ValueLine label={t('ballistics.value.through')} pick={value.all.through} name={name} onHover={setHover} />
                ) : (
                  <span className="bl-value__none">{t('ballistics.value.none', { n: target })}</span>
                )}
                {value.all.easily && <ValueLine label={t('ballistics.value.easily')} pick={value.all.easily} name={name} onHover={setHover} />}
                {value.screen && <ValueLine label={t('ballistics.value.onScreen')} pick={value.screen} name={name} onHover={setHover} screen />}
              </div>
            </div>
          )}

          {owned.length > 0 && (
            <section className="bl-owned" aria-label={t('ballistics.owned.title', { n: target })}>
              <header className="bl-owned__head">
                <Camera weight="fill" />
                <strong>{t('ballistics.owned.title', { n: target })}</strong>
                <HelpTip>{t('ballistics.owned.help')}</HelpTip>
                {onClearScreen && (
                  <Button size="sm" variant="tertiary" icon={<Trash />} onClick={onClearScreen}>
                    {t('ballistics.owned.clear')}
                  </Button>
                )}
              </header>
              {owned.map((g) => (
                <div key={g.caliber} className={`bl-owned__group${g.caliber === caliber ? ' is-on' : ''}`}>
                  <button
                    type="button"
                    className="bl-owned__cal"
                    onClick={() => setPick({ kind: 'caliber', id: g.caliber, label: caliberLabel(g.caliber, data, names) })}
                  >
                    {caliberLabel(g.caliber, data, names)}
                  </button>
                  <ol className="bl-owned__list">
                    {g.ids.map((id, i) => {
                      const a = data.ammo[id];
                      const e = classEffect(a.p, target);
                      return (
                        <li
                          key={id}
                          className={`${i === 0 ? 'is-best' : ''}${hover === id ? ' is-hover' : ''}`}
                          title={`${name(id)} · ${t(`ballistics.effect.${e}`)}`}
                          onMouseEnter={() => setHover(id)}
                          onMouseLeave={() => setHover(null)}
                        >
                          {i === 0 && <Crown weight="fill" className="bl-owned__crown" aria-label={t('ballistics.owned.best')} />}
                          <img className="gs-img" src={itemIcon(id)} alt="" loading="lazy" />
                          <span className="bl-owned__name">{short(id)}</span>
                          <span className="bl-owned__pen">{a.p ?? 0}</span>
                          <span className={`bl-owned__eff${e === 0 ? ' is-zero' : ''}`} style={{ background: EFFECT_TINTS[e] }}>
                            {e}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </section>
          )}

          <PenChart data={data} ids={rows} short={short} hover={hover} onHover={setHover} seen={seen} />

          <div className="bl-table-wrap">
            <table className="bl-table">
              <thead>
                <tr>
                  {th('name', t('ballistics.col.name'))}
                  {th('d', t('ballistics.col.damage'))}
                  {th('p', t('ballistics.col.pen'))}
                  {th('a', t('ballistics.col.armor'), t('ballistics.col.armorHint'))}
                  {th('f', t('ballistics.col.frag'))}
                  {th('v', t('ballistics.col.speed'))}
                  {CLASSES.map((c) => (
                    <th key={c} className="bl-class-h" title={t('ballistics.classHint', { n: c })}>
                      {c}
                    </th>
                  ))}
                  {th('price', t('ballistics.col.price'))}
                </tr>
              </thead>
              <tbody>
                {rows.map((id, i) => {
                  const a = data.ammo[id];
                  const p = priceInfo(id);
                  const b = buyOf.get(id);
                  const locked = b?.can === false;
                  return (
                    <Fragment key={id}>
                    {i === firstLocked && (
                      <tr className="bl-divider">
                        <td colSpan={7 + CLASSES.length}>
                          <LockSimple weight="fill" /> {t('ballistics.buy.lockedHeader')}
                        </td>
                      </tr>
                    )}
                    <tr
                      id={`bl-${id}`}
                      className={`${hover === id ? 'is-hover' : ''}${seen.has(id) ? ' is-seen' : ''}${locked ? ' is-cannot' : ''}`}
                      onMouseEnter={() => setHover(id)}
                      onMouseLeave={() => setHover(null)}
                    >
                      <td className="bl-name">
                        <div>
                        <img className="gs-img" src={itemIcon(id)} alt="" loading="lazy" />
                        <span>
                          {name(id)}
                          {a.t && <span className="bl-tag">{t('ballistics.tracer')}</span>}
                          {id === bestId && <span className="bl-tag bl-tag--value">{t('ballistics.value.tag')}</span>}
                          {seen.has(id) && (
                            <span className="bl-tag bl-tag--seen">
                              <Camera />
                            </span>
                          )}
                        </span>
                        </div>
                      </td>
                      <td className="bl-num">{a.n ? `${a.d ?? 0}×${a.n}` : (a.d ?? '—')}</td>
                      <td className="bl-num bl-pen">{a.p ?? 0}</td>
                      <td className="bl-num">{a.a ?? 0}%</td>
                      <td className="bl-num">{Math.round((a.f ?? 0) * 100)}%</td>
                      <td className="bl-num">{a.v ? `${a.v}` : '—'}</td>
                      {CLASSES.map((c) => {
                        const e = classEffect(a.p, c);
                        return (
                          <td key={c} className="bl-class" title={t(`ballistics.effect.${e}`)}>
                            <span className={e === 0 ? 'is-zero' : undefined} style={{ background: EFFECT_TINTS[e] }}>{e}</span>
                          </td>
                        );
                      })}
                      {b && !locked ? (
                        <td className="bl-num bl-price bl-buy is-can" title={b.fromScreen ? t('ballistics.buy.fromScreen') : t('ballistics.buy.estimate')}>
                          {b.via ? `${b.via.price.toLocaleString(i18n.language)} ₽` : p.price > 0 ? `${p.price.toLocaleString(i18n.language)} ₽` : '—'}
                          <small>
                            <CheckCircle weight="fill" className="bl-buy__icon" />{' '}
                            {b.via?.kind === 'flea'
                              ? t('ballistics.flea')
                              : b.via
                                ? `${traders[b.via.trader] ?? ''} ${t('ballistics.ll', { n: b.via.level })}`
                                : t('ballistics.buy.yes')}
                            {b.fromScreen && <Camera className="bl-buy__shot" />}
                          </small>
                        </td>
                      ) : (
                        <td className="bl-num bl-price bl-buy is-cannot" title={b?.fromScreen ? t('ballistics.buy.fromScreen') : t('ballistics.buy.estimate')}>
                          {p.price > 0 ? `${p.price.toLocaleString(i18n.language)} ₽` : '—'}
                          <small>
                            <LockSimple weight="fill" className="bl-buy__icon" /> {b ? whyText(b) : ''}
                            {b?.fromScreen && <Camera className="bl-buy__shot" />}
                          </small>
                        </td>
                      )}
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="gs-hint bl-foot">
            {t('ballistics.legend')}{' '}
            {[4, 3, 2, 1, 0].map((e) => (
              <span key={e} className="bl-legend">
                <span className={e === 0 ? 'is-zero' : undefined} style={{ background: EFFECT_TINTS[e] }}>{e}</span> {t(`ballistics.effect.${e}`)}
              </span>
            ))}
            <br />
            {t('ballistics.source', { date: new Date(data.generatedAt).toLocaleDateString(i18n.language) })}
          </p>
        </div>
      )}
    </div>
  );
}

const VALUE_CLASSES = [2, 3, 4, 5, 6] as const;

/** One best-value pick: what it is for, the cartridge and its price per round. */
function ValueLine({
  label,
  pick,
  name,
  onHover,
  screen,
}: {
  label: string;
  pick: ValuePick;
  name: (id: string) => string;
  onHover: (id: string | null) => void;
  screen?: boolean;
}) {
  const { i18n } = useTranslation();
  return (
    <span className="bl-value__pick" onMouseEnter={() => onHover(pick.id)} onMouseLeave={() => onHover(null)}>
      <small>
        {screen && <Camera />} {label}
      </small>
      <strong>{name(pick.id)}</strong>
      <span className="bl-price">{pick.price.toLocaleString(i18n.language)} ₽</span>
    </span>
  );
}

/** Penetration (x) against damage (y), with the armor classes as bands. */
function PenChart({
  data,
  ids,
  short,
  hover,
  onHover,
  seen,
}: {
  data: AmmoData;
  ids: string[];
  short: (id: string) => string;
  hover: string | null;
  onHover: (id: string | null) => void;
  seen: Set<string>;
}) {
  const { t } = useTranslation();
  if (ids.length === 0) return null;
  const W = 640;
  const H = 240;
  const L = 40;
  const B = 28;
  const T = 26;
  const maxP = Math.max(70, ...ids.map((id) => (data.ammo[id].p ?? 0) + 4));
  const maxD = Math.max(60, ...ids.map((id) => totalDamage(data.ammo[id]) * 1.1));
  const x = (p: number) => L + (p / maxP) * (W - L - 10);
  const y = (d: number) => H - B - (d / maxD) * (H - B - T);
  return (
    <svg className="bl-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('ballistics.chart')}>
      {CLASSES.map((c) => (
        <g key={c}>
          <rect x={x((c - 1) * 10)} y={T} width={x(c * 10) - x((c - 1) * 10)} height={H - B - T} className={c % 2 ? 'bl-band' : 'bl-band bl-band--alt'} />
          <text x={(x((c - 1) * 10) + x(c * 10)) / 2} y={T - 6} className="bl-band-label">
            {t('ballistics.classShort', { n: c })}
          </text>
        </g>
      ))}
      <line x1={L} y1={H - B} x2={W - 10} y2={H - B} className="bl-axis" />
      <line x1={L} y1={T} x2={L} y2={H - B} className="bl-axis" />
      {[0, 10, 20, 30, 40, 50, 60, 70].filter((v) => v <= maxP).map((v) => (
        <text key={v} x={x(v)} y={H - B + 14} className="bl-tick">
          {v}
        </text>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <text key={f} x={L - 6} y={y(maxD * f) + 3} className="bl-tick bl-tick--y">
          {Math.round(maxD * f)}
        </text>
      ))}
      <text x={W - 12} y={H - 4} className="bl-axis-label" textAnchor="end">
        {t('ballistics.col.pen')} →
      </text>
      <text x={4} y={T - 6} className="bl-axis-label">
        {t('ballistics.col.damage')}
      </text>
      {ids.map((id) => {
        const a = data.ammo[id];
        const cx = x(a.p ?? 0);
        const cy = y(totalDamage(a));
        const on = hover === id;
        return (
          <g key={id} className={`bl-dot${on ? ' is-on' : ''}${seen.has(id) ? ' is-seen' : ''}`} onMouseEnter={() => onHover(id)} onMouseLeave={() => onHover(null)}>
            <circle cx={cx} cy={cy} r={on ? 6 : 4} />
            <text x={cx + 7} y={cy - 5}>
              {short(id)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
