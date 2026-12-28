/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useExport } from '../hooks/useExport';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { renderHook, act } from '@testing-library/react';

describe('useExport Hook', () => {
  it('should initialize with isExporting false', () => {
    const { result } = renderHook(() => useExport());
    expect(result.current.isExporting).toBe(false);
  });
});

describe('useLocalStorage Hook', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('should use initial value if localStorage is empty', () => {
    const { result } = renderHook(() => useLocalStorage('test-key', 'initial'));
    expect(result.current[0]).toBe('initial');
  });

  it('should update localStorage when value changes', () => {
    const { result } = renderHook(() => useLocalStorage('test-key', 'initial'));

    act(() => {
      result.current[1]('updated');
    });

    expect(result.current[0]).toBe('updated');
    expect(window.localStorage.getItem('test-key')).toBe(JSON.stringify('updated'));
  });

  it('should initialize from existing localStorage value', () => {
    window.localStorage.setItem('test-key', JSON.stringify('existing'));
    const { result } = renderHook(() => useLocalStorage('test-key', 'initial'));
    expect(result.current[0]).toBe('existing');
  });
});

describe('useLocalStorage save status', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('reports a failed save and clears it after a later success', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useLocalStorage('test-key', 'initial'));
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    act(() => result.current[1]('too big'));
    expect(result.current[0]).toBe('too big');
    expect(result.current[2]).toBe(true);

    act(() => result.current[1]('small'));
    expect(result.current[2]).toBe(false);
    spy.mockRestore();
  });

  it('applies two functional updates in a row', () => {
    const { result } = renderHook(() => useLocalStorage('test-key', 1));
    act(() => {
      result.current[1]((n) => n + 1);
      result.current[1]((n) => n + 1);
    });
    expect(result.current[0]).toBe(3);
  });

  it('treats a stored value of the wrong type as missing', () => {
    window.localStorage.setItem('test-key', '{"a":1}');
    const isText = (v: unknown): v is string => typeof v === 'string';
    const { result } = renderHook(() => useLocalStorage('test-key', 'initial', isText));
    expect(result.current[0]).toBe('initial');
  });
});

describe('useLocalStorage delayed saving', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  const saved = () => window.localStorage.getItem('slow-key');
  const render = () => renderHook(() => useLocalStorage('slow-key', 'a', undefined, 300));

  it('saves only the last value, after the delay', () => {
    vi.useFakeTimers();
    const { result } = render();
    act(() => result.current[1]('b'));
    act(() => { vi.advanceTimersByTime(200); });
    act(() => result.current[1]('c'));
    act(() => { vi.advanceTimersByTime(299); });
    expect(result.current[0]).toBe('c');
    expect(saved()).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(saved()).toBe('"c"');
    vi.useRealTimers();
  });

  it('saves at once when the page is hidden', () => {
    const { result } = render();
    act(() => result.current[1]('b'));
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(saved()).toBe('"b"');
    hidden.mockRestore();
  });
});
