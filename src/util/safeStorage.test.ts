import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addQuotaRelief, isQuotaError, safeGet, safeSet } from './safeStorage';

const quota = () => new DOMException('full', 'QuotaExceededError');

describe('safeSet', () => {
  const removers: Array<() => void> = [];
  const relief = (fn: () => boolean) => {
    const spy = vi.fn(fn);
    removers.push(addQuotaRelief(spy));
    return spy;
  };

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    removers.splice(0).forEach((remove) => remove());
    vi.restoreAllMocks();
  });

  it('stores the value', () => {
    expect(safeSet('k', 'v')).toBe(true);
    expect(localStorage.getItem('k')).toBe('v');
  });

  it('never throws: a refused write answers false', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const spy = relief(() => true);
    expect(safeSet('k', 'v')).toBe(false);
    // Only a full quota is worth freeing space for.
    expect(spy).not.toHaveBeenCalled();
  });

  it('on a full quota, frees space and tries once more', () => {
    const realSet = Storage.prototype.setItem;
    let full = true;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (full) throw quota();
      realSet.call(this, key, value);
    });
    const spy = relief(() => {
      full = false;
      return true;
    });

    expect(safeSet('k', 'v')).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('k')).toBe('v');
  });

  it('gives up when nothing could be freed, without trying again', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw quota();
    });
    relief(() => false);
    expect(safeSet('k', 'v')).toBe(false);
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it('a relief that throws does not stop the others', () => {
    const realSet = Storage.prototype.setItem;
    let full = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (full) throw quota();
      realSet.call(this, key, value);
    });
    relief(() => {
      throw new Error('broken');
    });
    relief(() => {
      full = false;
      return true;
    });
    expect(safeSet('k', 'v')).toBe(true);
  });

  it('reports a failing key once, not on every write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw quota();
    });
    safeSet('tc_rail_width_test', '300');
    safeSet('tc_rail_width_test', '301');
    safeSet('tc_rail_width_test', '302');
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe('safeGet and isQuotaError', () => {
  afterEach(() => vi.restoreAllMocks());

  it('safeGet reads, and answers null when storage is unavailable', () => {
    localStorage.setItem('k', 'v');
    expect(safeGet('k')).toBe('v');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(safeGet('k')).toBeNull();
  });

  it('knows a full quota in each engine\'s spelling', () => {
    expect(isQuotaError(quota())).toBe(true);
    expect(isQuotaError(new DOMException('full', 'NS_ERROR_DOM_QUOTA_REACHED'))).toBe(true);
    expect(isQuotaError({ name: 'Error', code: 22 })).toBe(true);
    expect(isQuotaError(new DOMException('denied', 'SecurityError'))).toBe(false);
    expect(isQuotaError(new Error('x'))).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});
