import { create, type Font } from 'fontkit';
import PDFDocument from 'pdfkit';
import { formatDuration, formatMoney, type SharedReport } from '@workra/shared';
import { fonts } from '../fonts.js';
import { dayIn } from '../utils/dates.js';

const INK = '#1b2430';
const FADED = '#5c6672';
const RULE = '#c3cbd1';
const MARGIN = 56;

type Face = 'heading' | 'body' | 'strong';

const known = {
  heading: create(fonts.heading) as Font,
  body: create(fonts.body) as Font,
  strong: create(fonts.strong) as Font,
};

function covers(face: Face, text: string): boolean {
  return [...text].every((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code < 32 || known[face].hasGlyphForCodePoint(code);
  });
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const prettyDay = (day: string) => dayFormat.format(new Date(day));
const shortDay = (day: string) => prettyDay(day).replace(/ \d+$/, '');

function clock(at: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at));
}

interface Column {
  x: number;
  width: number;
  align?: 'right';
}

// the same document a client sees behind a shared link, on a4. everything it prints comes
// from the snapshot, so it cannot show more than that page does.
export function renderReportPdf(report: SharedReport): PDFKit.PDFDocument {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: 64, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: {
      Title: `${report.roomName}, ${prettyDay(report.range.from)} to ${prettyDay(report.range.to)}`,
      Author: report.preparedBy,
    },
  });
  for (const [name, data] of Object.entries(fonts)) doc.registerFont(name, data);

  const right = doc.page.width - MARGIN;
  const width = right - MARGIN;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  const type = (face: Face, size: number, color: string, text: string) =>
    doc.font(covers(face, text) ? face : 'fallback').fontSize(size).fillColor(color);

  const measure = (face: Face, size: number, text: string, column: Column) =>
    type(face, size, INK, text).heightOfString(text, { width: column.width, features: ['tnum'] });

  const put = (face: Face, size: number, color: string, text: string, column: Column, y: number) =>
    type(face, size, color, text).text(text, column.x, y, {
      width: column.width,
      align: column.align ?? 'left',
      // figures of equal width, so columns of numbers line up.
      features: ['tnum'],
    });

  const rule = (y: number, from = MARGIN, color = RULE) =>
    doc.moveTo(from, y).lineTo(right, y).lineWidth(0.6).strokeColor(color).stroke();

  const full: Column = { x: MARGIN, width };

  function room(needed: number): boolean {
    if (doc.y + needed <= bottom()) return false;
    doc.addPage();
    return true;
  }

  function heading(text: string): void {
    room(70);
    doc.y += 22;
    put('heading', 13, INK, text, full, doc.y);
    doc.y += 6;
  }

  put('heading', 24, INK, report.roomName, full, MARGIN);
  put(
    'body',
    10.5,
    FADED,
    `${prettyDay(report.range.from)} to ${prettyDay(report.range.to)}, prepared by ${report.preparedBy}`,
    full,
    doc.y + 4,
  );
  doc.y += 16;

  const { billing } = report;
  const parties = [
    { label: 'from', text: billing?.senderDetails },
    { label: 'for', text: billing?.clientDetails },
  ].filter((party) => party.text);
  if (parties.length > 0) {
    const top = doc.y;
    const ends = parties.map(({ label, text }, i) => {
      const column = { x: MARGIN + i * (width / 2), width: width / 2 - 16 };
      put('body', 9, FADED, label, column, top);
      put('body', 10, INK, text ?? '', column, doc.y + 1);
      return doc.y;
    });
    doc.y = Math.max(...ends) + 14;
  }

  if (report.note) {
    put('body', 10.5, INK, report.note, full, doc.y);
    doc.y += 6;
  }

  heading('time');
  const money = (minor: number) => (billing ? formatMoney(minor, billing.currency) : '');
  // a single rate is said once, by the total. the column only appears when there are several.
  const rates = [...new Set(report.sessions.flatMap((s) => (s.amount === null ? [] : [s.rate])))];
  const showRates = rates.length > 1;

  const day: Column = { x: MARGIN, width: 48 };
  const from: Column = { x: MARGIN + 52, width: 34 };
  const to: Column = { x: MARGIN + 88, width: 42 };
  const amount: Column = { x: right - 74, width: 74, align: 'right' };
  const rate: Column = { x: right - 140, width: 62, align: 'right' };
  const timeEnd = billing ? (showRates ? rate.x : amount.x) - 4 : right;
  const time: Column = { x: timeEnd - 52, width: 52, align: 'right' };
  const what: Column = { x: MARGIN + 134, width: time.x - MARGIN - 146 };

  function tableHead(): void {
    const y = doc.y;
    put('body', 8.5, FADED, 'day', day, y);
    put('body', 8.5, FADED, 'from', from, y);
    put('body', 8.5, FADED, 'to', to, y);
    put('body', 8.5, FADED, 'work', what, y);
    if (billing) {
      if (showRates) put('body', 8.5, FADED, 'rate', rate, y);
      put('body', 8.5, FADED, 'amount', amount, y);
    }
    put('body', 8.5, FADED, 'time', time, y);
    doc.y += 4;
    rule(doc.y);
    doc.y += 6;
  }
  tableHead();

  const severalPeople = new Set(report.sessions.map((s) => s.who)).size > 1;
  let previousDay = '';
  for (const s of report.sessions) {
    const detail = [severalPeople ? s.who : null, s.task, s.summary].filter(Boolean).join('. ');
    const height =
      measure('body', 10, s.intent, what) + (detail ? measure('body', 9, detail, what) + 1 : 0);
    if (room(height + 10)) {
      tableHead();
      previousDay = '';
    }
    const y = doc.y;
    if (s.day !== previousDay) put('body', 10, INK, shortDay(s.day), day, y);
    previousDay = s.day;
    const { tz } = report.range;
    const nextDay = dayIn(tz, new Date(s.endTime)) === s.day ? '' : ' +1';
    put('body', 10, FADED, clock(s.startTime, tz), from, y);
    put('body', 10, FADED, clock(s.endTime, tz) + nextDay, to, y);
    if (billing) {
      const billed = s.amount !== null;
      if (showRates && billed) put('body', 10, FADED, money(s.rate ?? 0), rate, y);
      put('body', 10, billed ? INK : FADED, billed ? money(s.amount ?? 0) : 'not billed', amount, y);
    }
    put('body', 10, INK, formatDuration(s.duration), time, y);
    put('body', 10, INK, s.intent, what, y);
    if (detail) put('body', 9, FADED, detail, what, doc.y + 1);
    doc.y = y + height + 8;
  }
  if (report.sessions.length === 0) {
    put('body', 10, FADED, 'no time was tracked in this period.', full, doc.y);
    doc.y += 8;
  }

  // a total sits on a single rule with a double one under it, as in any ledger.
  function total(label: string, value: string, strong: boolean): void {
    const y = doc.y;
    const face = strong ? 'strong' : 'body';
    put(face, 10.5, INK, label, { x: right - 260, width: 150 }, y);
    put(face, 10.5, INK, value, { x: right - 110, width: 110, align: 'right' }, y);
    doc.y = y + 18;
  }
  room(billing ? 130 : 50);
  rule(doc.y, right - 260, INK);
  doc.y += 7;
  if (billing) {
    total('time', formatDuration(report.summary.totalDuration), false);
    if (billing.billableDuration !== report.summary.totalDuration) {
      total('billable time', formatDuration(billing.billableDuration), false);
    }
    if (rates.length === 1) total('rate per hour', money(rates[0] ?? 0), false);
    if (billing.taxPercent) {
      total('subtotal', money(billing.subtotal), false);
      total(`tax at ${billing.taxPercent}%`, money(billing.tax), false);
    }
    total('total', money(billing.total), true);
  } else {
    total('total', formatDuration(report.summary.totalDuration), true);
  }
  rule(doc.y, right - 260, INK);
  rule(doc.y + 2.5, right - 260, INK);
  doc.y += 10;

  if (report.completedTasks.length > 0) {
    heading('finished');
    for (const task of report.completedTasks) {
      const title: Column = { x: from.x, width: width - 52 };
      const height = measure('body', 10, task.title, title);
      room(height + 6);
      const y = doc.y;
      put('body', 10, FADED, shortDay(dayIn(report.range.tz, new Date(task.completedAt))), day, y);
      put('body', 10, INK, task.title, title, y);
      doc.y = y + height + 5;
    }
  }

  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    doc.switchToPage(i);
    // text placed inside the bottom margin would otherwise start a new page.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 40;
    const footer = `times are in ${report.range.tz.replaceAll('_', ' ')}`;
    put('body', 8.5, FADED, footer, full, y);
    put('body', 8.5, FADED, `${i - start + 1} of ${count}`, { ...full, align: 'right' }, y);
  }
  doc.end();
  return doc;
}
