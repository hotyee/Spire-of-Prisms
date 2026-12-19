import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASTROLABE_ICONS } from '../../src/ui/icons';

describe('Spire M6-B: Monochrome SVG icons & HUD declutter', () => {
  it('provides clean single-color SVG markup for every ASTROLABE_ICONS entry', () => {
    const entries = Object.entries(ASTROLABE_ICONS);
    expect(entries.length).toBeGreaterThanOrEqual(10);
    for (const [id, svg] of entries) {
      expect(svg.startsWith('<svg '), `${id} should start with <svg`).toBe(true);
      expect(svg.endsWith('</svg>'), `${id} should end with </svg>`).toBe(true);
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('aria-hidden="true"');
    }
  });

  it('replaces the stale Spire M1 badge and colorful stat emojis in index.html', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html).not.toContain('Spire M1');
    expect(html).toContain('斷光紀');
    expect(html).not.toContain('❤️');
    expect(html).not.toContain('💰');
    expect(html).not.toContain('✨ 配方');
    expect(html).toContain('id="btn-pause"');
    expect(html).toContain('⏸ 暫停'); // preserved for E2E assertion
    expect(html).toContain('class="legend-bar"');
  });
});
