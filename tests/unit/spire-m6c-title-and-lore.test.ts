import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getActLoreSubtitle } from '../../src/ui/expansion-banner';

describe('Spire M6-C: Title screen &《斷光紀》lore copy', () => {
  it('returns distinct poetic lore captions for Act 1, 2, and 3', () => {
    const a1 = getActLoreSubtitle(1);
    const a2 = getActLoreSubtitle(2);
    const a3 = getActLoreSubtitle(3);
    expect(a1).toContain('暮光石基');
    expect(a2).toContain('星穹迴廊');
    expect(a3).toContain('蝕光之巔');
    expect(new Set([a1, a2, a3]).size).toBe(3);
    expect(getActLoreSubtitle(0)).toBe(a1);
    expect(getActLoreSubtitle(99)).toBe(a3);
  });

  it('removes stale rectangular board dimensions and uses 斷光紀 copy on the title screen', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/screens.ts'), 'utf8');
    expect(src).not.toContain('11×9 → 13×11 → 15×13');
    expect(src).toContain('斷光紀');
    expect(src).toContain('title-heading-serif');
    expect(src).toContain('踏入折光塔');
  });
});
