#!/usr/bin/env node
/**
 * WCAG 2.2 AA Color Contrast Compliance Checker
 * Verifies that key text and interface tokens meet contrast thresholds:
 * Normal text: >= 4.5:1
 * Large text & UI components/borders: >= 3.0:1
 */

function hexToRgb(hex) {
  const cleanHex = hex.replace('#', '').trim();
  const fullHex = cleanHex.length === 3
    ? cleanHex.split('').map(c => c + c).join('')
    : cleanHex;
  const num = parseInt(fullHex, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance({ r, g, b }) {
  const [sR, sG, sB] = [r, g, b].map(val => {
    const v = val / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * sR + 0.7152 * sG + 0.0722 * sB;
}

function contrastRatio(hex1, hex2) {
  const lum1 = relativeLuminance(hexToRgb(hex1));
  const lum2 = relativeLuminance(hexToRgb(hex2));
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

const tokens = [
  // Light theme tokens (SchemeGuide unified design system)
  { name: 'Light Ink on Canvas', fg: '#09090b', bg: '#ffffff', min: 4.5 },
  { name: 'Light Muted Text on Surface', fg: '#52525b', bg: '#ffffff', min: 4.5 },
  { name: 'Light Link Blue on Canvas', fg: '#1d4ed8', bg: '#ffffff', min: 4.5 },
  { name: 'Light Emerald Brand on Canvas', fg: '#047857', bg: '#ffffff', min: 4.5 },
  { name: 'Primary Button White on Emerald', fg: '#ffffff', bg: '#047857', min: 4.5 },
  { name: 'Light Error Alert on Light BG', fg: '#b42318', bg: '#fbeae8', min: 4.5 },
  { name: 'Light Success Badge on Light BG', fg: '#065f46', bg: '#ecfdf5', min: 4.5 },
  { name: 'Interactive Emerald Ring on Surface', fg: '#059669', bg: '#f4f4f5', min: 3.0 },

  // Reserved contrast reference pairs
  { name: 'Warning Amber on Warm BG', fg: '#9a5b00', bg: '#fbf1de', min: 4.5 },
  { name: 'Dark Text on High-Contrast BG', fg: '#f5f5fe', bg: '#090916', min: 4.5 },
  { name: 'Light Secondary Ink on Sunken BG', fg: '#27272a', bg: '#f4f4f5', min: 4.5 },
  { name: 'Light Subtle Text on Canvas', fg: '#71717a', bg: '#ffffff', min: 4.5 },
];

let failedCount = 0;
console.log('=== WCAG 2.2 AA Design Token Contrast Audit ===\n');

for (const t of tokens) {
  const ratio = contrastRatio(t.fg, t.bg);
  const ratioFormatted = ratio.toFixed(2) + ':1';
  const passed = ratio >= t.min;

  if (passed) {
    console.log(`[PASS] ${t.name}: ${ratioFormatted} (min ${t.min}:1)`);
  } else {
    console.error(`[FAIL] ${t.name}: ${ratioFormatted} (REQUIRED ${t.min}:1, fg=${t.fg}, bg=${t.bg})`);
    failedCount++;
  }
}

console.log(`\nContrast Check Finished: ${tokens.length - failedCount} Passed, ${failedCount} Failed.`);
if (failedCount > 0) {
  process.exit(1);
} else {
  console.log('All color pairs conform to WCAG 2.2 AA contrast standards.');
  process.exit(0);
}
