import { describe, expect, it } from 'vitest';
import { currencyDigits, formatMoney, lineAmount, taxOn, toMinor } from '../src/index.ts';

const MINUTE = 60_000;

describe('money', () => {
  it('bills an hour at the hourly rate', () => {
    expect(lineAmount(60 * MINUTE, 6500)).toBe(6500);
  });

  it('rounds each line to a whole minor unit', () => {
    // 20 minutes at 65.00 is 21.6666...
    expect(lineAmount(20 * MINUTE, 6500)).toBe(2167);
    expect(lineAmount(0, 6500)).toBe(0);
  });

  it('sums rounded lines, so the total is what the lines say', () => {
    const lines = [20, 20, 20].map((m) => lineAmount(m * MINUTE, 6500));
    expect(lines.reduce((a, b) => a + b, 0)).toBe(6501);
  });

  it('knows yen has no minor unit', () => {
    expect(currencyDigits('JPY')).toBe(0);
    expect(toMinor(8000, 'JPY')).toBe(8000);
    expect(toMinor(65.5, 'EUR')).toBe(6550);
  });

  it('does not inherit float error from the input', () => {
    expect(toMinor(1.1 + 2.2, 'EUR')).toBe(330);
    expect(toMinor(19.99, 'USD')).toBe(1999);
  });

  it('applies tax once, on the subtotal', () => {
    expect(taxOn(10_000, 20)).toBe(2000);
    expect(taxOn(333, 5.5)).toBe(18);
  });

  it('formats in the currency', () => {
    expect(formatMoney(123_456, 'EUR')).toBe('€1,234.56');
    expect(formatMoney(8000, 'JPY')).toMatch(/8,000$/);
  });
});
