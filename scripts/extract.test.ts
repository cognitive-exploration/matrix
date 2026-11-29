import { describe, expect, it } from 'vitest';
import catalog from '../src/data/catalog.json';

// 生成済みの catalog.json が仕様の件数・構造を保っていることを確かめる
describe('catalog.json', () => {
  const subs = (xs: { subs: unknown[] }[]) => xs.reduce((a, x) => a + x.subs.length, 0);

  it('様相は12・中分類は88', () => {
    expect(catalog.aspects.map((a) => a.id)).toEqual(Array.from({ length: 12 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`));
    expect(subs(catalog.aspects)).toBe(88);
  });

  it('認知操作は16・下位パターンは143', () => {
    expect(catalog.operations).toHaveLength(16);
    expect(subs(catalog.operations)).toBe(143);
  });

  it('Map B は4行×4列で、各操作が一つの位置を持つ', () => {
    expect(catalog.groups).toHaveLength(4);
    const pos = new Set(catalog.operations.map((o) => `${o.group}-${o.col}`));
    expect(pos.size).toBe(16);
  });

  it('各操作は自問を持ち、中分類・下位パターンは親の ID を接頭辞に持つ', () => {
    for (const o of catalog.operations) {
      expect(o.question.length).toBeGreaterThan(0);
      for (const s of o.subs) expect(s.id.startsWith(o.id + '.')).toBe(true);
    }
    for (const a of catalog.aspects) for (const s of a.subs) expect(s.id.startsWith(a.id + '.')).toBe(true);
  });
});
