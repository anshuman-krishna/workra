import { z } from 'zod';

// amounts are integers in the currency's smallest unit (cents, pence, yen). floats never
// touch a total.
export const CURRENCIES = [
  'EUR', 'USD', 'GBP', 'INR', 'CHF', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK',
  'SGD', 'JPY', 'BRL', 'ZAR', 'AED',
] as const;
export type Currency = (typeof CURRENCIES)[number];
export const currencySchema = z.enum(CURRENCIES);

const HOUR_MS = 3_600_000;

export function currencyDigits(currency: Currency): number {
  const { maximumFractionDigits } = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return maximumFractionDigits ?? 2;
}

// each line is rounded on its own and totals add up the rounded lines, so a statement
// always sums to the figure printed at the bottom.
export function lineAmount(durationMs: number, hourlyRate: number): number {
  return Math.round((durationMs * hourlyRate) / HOUR_MS);
}

export function taxOn(subtotal: number, percent: number): number {
  return Math.round((subtotal * percent) / 100);
}

export function toMajor(minor: number, currency: Currency): number {
  return minor / 10 ** currencyDigits(currency);
}

export function toMinor(major: number, currency: Currency): number {
  return Math.round(major * 10 ** currencyDigits(currency));
}

export function formatMoney(minor: number, currency: Currency, locale = 'en-GB'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
    toMajor(minor, currency),
  );
}
