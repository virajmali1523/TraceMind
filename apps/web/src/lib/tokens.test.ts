import assert from 'node:assert/strict';
import test from 'node:test';

function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('design system color pairs satisfy WCAG 2.2 AA (>= 4.5:1 normal text)', () => {
  const pairs: Array<{ label: string; fg: string; bg: string; minRatio: number }> = [
    { label: 'Primary white on crimson button', fg: '#ffffff', bg: '#98272a', minRatio: 4.5 },
    { label: 'Primary text on tint', fg: '#98272a', bg: '#fbeaea', minRatio: 4.5 },
    { label: 'Primary hover text on tint', fg: '#7a1e21', bg: '#fbeaea', minRatio: 4.5 },
    { label: 'Secondary slate button white on #334155', fg: '#ffffff', bg: '#334155', minRatio: 4.5 },
    { label: 'Body text on crisp surface', fg: '#1e242b', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Body text on off-white canvas', fg: '#1e242b', bg: '#f8f9fa', minRatio: 4.5 },
    { label: 'Muted text on crisp surface', fg: '#5c6773', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Muted text on off-white canvas', fg: '#5c6773', bg: '#f8f9fa', minRatio: 4.5 },
    { label: 'Success text on white', fg: '#166549', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Success text on success tint', fg: '#166549', bg: '#ecfdf5', minRatio: 4.5 },
    { label: 'Warning text on white', fg: '#92400e', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Warning text on warning tint', fg: '#92400e', bg: '#fffbeb', minRatio: 4.5 },
    { label: 'Danger text on white', fg: '#b42318', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Danger text on danger tint', fg: '#b42318', bg: '#fef2f2', minRatio: 4.5 },
    { label: 'Info text on white', fg: '#1d4ed8', bg: '#ffffff', minRatio: 4.5 },
    { label: 'Info text on info tint', fg: '#1d4ed8', bg: '#eff6ff', minRatio: 4.5 },
  ];

  for (const pair of pairs) {
    const ratio = contrastRatio(pair.fg, pair.bg);
    assert.ok(
      ratio >= pair.minRatio,
      `${pair.label} contrast ${ratio.toFixed(2)}:1 is below ${pair.minRatio}:1`,
    );
  }
});
