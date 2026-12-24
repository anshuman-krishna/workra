import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { toSharedReport, type ReportResponse } from '@workra/shared';
import { createApp } from '../../src/app.js';
import { ReportShare } from '../../src/models/report-share.model.js';
import { Session } from '../../src/models/session.model.js';
import { renderReportPdf } from '../../src/reports/pdf.js';
import * as authService from '../../src/services/auth.service.js';
import { reportCsv } from '../../src/services/export.service.js';
import * as reportService from '../../src/services/report.service.js';
import * as roomService from '../../src/services/room.service.js';
import * as sessionService from '../../src/services/session.service.js';
import * as shareService from '../../src/services/share.service.js';
import { addMember, newRoom, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();
const april = { from: '2026-04-01', to: '2026-04-30' };

async function billedRoom(rate: number | null = 6500, taxPercent: number | null = null) {
  const { owner, roomId } = await newRoom('Kowalski & Søn');
  await roomService.updateRoom(owner.id, roomId, { hourlyRate: rate, taxPercent });
  const add = (day: number, minutes: number, billable = true) => {
    const start = Date.UTC(2026, 3, day, 9);
    return sessionService.createEntry(owner.id, {
      roomId,
      intent: `day ${day}`,
      billable,
      startTime: new Date(start).toISOString(),
      endTime: new Date(start + minutes * 60_000).toISOString(),
    });
  };
  const report = () => reportService.generateRoomReport(owner.id, roomId, april);
  return { owner, roomId, add, report };
}

const sumOfLines = (report: ReportResponse) =>
  report.sessions.reduce((sum, s) => sum + (s.amount ?? 0), 0);

describe('amounts', () => {
  it('add up to exactly what the lines say', async () => {
    const { add, report } = await billedRoom(6500);
    for (const day of [1, 2, 3, 4, 5, 6, 7]) await add(day, 20);
    const { billing, ...rest } = await report();
    expect(billing).toMatchObject({ subtotal: 7 * 2167, tax: 0, total: 7 * 2167, currency: 'EUR' });
    expect(sumOfLines({ billing, ...rest })).toBe(billing?.subtotal);
  });

  it('leave out what is not billable', async () => {
    const { add, report } = await billedRoom(6000);
    await add(1, 60);
    await add(2, 60, false);
    const { billing, summary, sessions } = await report();
    expect(summary.totalDuration).toBe(2 * 3_600_000);
    expect(billing).toMatchObject({ billableDuration: 3_600_000, total: 6000 });
    expect(sessions[1].amount).toBeNull();
  });

  it('put tax on the subtotal', async () => {
    const { add, report } = await billedRoom(6000, 20);
    await add(1, 90);
    expect((await report()).billing).toMatchObject({ subtotal: 9000, tax: 1800, total: 10800 });
  });

  it('keep the rate that applied when the work was done', async () => {
    const { owner, roomId, add, report } = await billedRoom(5000);
    await add(1, 60);
    await roomService.updateRoom(owner.id, roomId, { hourlyRate: 8000 });
    await add(2, 60);
    expect((await report()).sessions.map((s) => s.amount)).toEqual([5000, 8000]);
  });

  it('use the current rate for time logged before there was one', async () => {
    const { owner, roomId, add, report } = await billedRoom(null);
    await add(1, 60);
    expect((await report()).billing).toBeNull();
    await roomService.updateRoom(owner.id, roomId, { hourlyRate: 4000 });
    expect((await report()).billing?.total).toBe(4000);
  });

  it('read sessions written before any of this existed', async () => {
    const { owner, roomId, report } = await billedRoom(6000);
    // straight into the collection, as version one left them.
    await Session.collection.insertOne({
      userId: (await Session.create({
        userId: owner.id, roomId, startTime: new Date('2026-01-01'), endTime: new Date('2026-01-01'),
        duration: 0, intent: 'x',
      })).userId,
      roomId: (await Session.findOne().lean())?.roomId,
      startTime: new Date('2026-04-02T09:00:00Z'),
      endTime: new Date('2026-04-02T10:00:00Z'),
      duration: 3_600_000,
      intent: 'from the old days',
      summary: null,
      linkedTaskId: null,
      createdAt: new Date('2026-04-02T09:00:00Z'),
      updatedAt: new Date('2026-04-02T09:00:00Z'),
    });
    const { sessions, billing } = await report();
    expect(sessions[0]).toMatchObject({ billable: true, source: 'timer', amount: 6000 });
    expect(billing?.total).toBe(6000);
  });

  it('refuse to change currency under time already logged', async () => {
    const { owner, roomId, add } = await billedRoom(6000);
    await roomService.updateRoom(owner.id, roomId, { currency: 'INR' });
    await add(1, 60);
    await expect(
      roomService.updateRoom(owner.id, roomId, { currency: 'USD' }),
    ).rejects.toThrow('already been logged');
  });
});

describe('a report about one person', () => {
  it('has their time, their tasks and their name on it, down to the shared link', async () => {
    const { owner, roomId, add } = await billedRoom(6000);
    await add(1, 60);
    const worker = await addMember(owner.id, roomId);
    await authService.updateProfile(worker.id, { displayName: 'Marta' });
    await sessionService.createEntry(worker.id, {
      roomId,
      intent: 'translate',
      startTime: '2026-04-02T09:00:00Z',
      endTime: '2026-04-02T11:00:00Z',
    });
    const query = { ...april, userId: worker.id };
    const report = await reportService.generateRoomReport(owner.id, roomId, query);
    expect(report).toMatchObject({ person: { displayName: 'Marta' }, billing: { total: 12000 } });
    expect(report.sessions.map((s) => s.intent)).toEqual(['translate']);

    const { url } = await shareService.createShare(owner.id, roomId, {
      ...query,
      expiresInDays: 7,
      includeAmounts: false,
    });
    const shared = await shareService.openShare(url.split('/r/')[1]);
    expect(shared).toMatchObject({ person: 'Marta', sessions: [{ who: 'Marta' }] });
    const links = await shareService.listShares(owner.id, roomId);
    expect(links).toMatchObject([{ person: 'Marta', from: april.from }]);

    const everyone = await reportService.generateRoomReport(owner.id, roomId, april);
    expect(everyone.person).toBeNull();
    expect(everyone.sessions).toHaveLength(2);
  });
});

describe('the period', () => {
  it('covers the last day to its end, and counts thirty days as thirty', async () => {
    const { owner, roomId } = await newRoom();
    const add = (startTime: string, endTime: string) =>
      sessionService.createEntry(owner.id, { roomId, intent: 'x', startTime, endTime });
    await add('2026-04-30T22:00:00Z', '2026-04-30T23:00:00Z');
    await add('2026-05-01T00:00:00Z', '2026-05-01T01:00:00Z');
    const report = await reportService.generateRoomReport(owner.id, roomId, april);
    expect(report.sessions).toHaveLength(1);
    expect(report.summary.narrative).toContain('1 of 30 days');
  });
});

describe('exports', () => {
  it('put money in the csv for the owner', async () => {
    const { add, report } = await billedRoom(6550);
    await add(1, 60);
    const [header, row] = reportCsv(await report()).split('\r\n');
    expect(header).toContain('rate,amount,currency');
    expect(row).toBe('2026-04-01,09:00,10:00,1.00,the owner,day 1,,,yes,65.50,65.50,EUR');
  });

  it('draw a pdf whatever people type', async () => {
    const { owner, roomId, add, report } = await billedRoom(6000, 20);
    await authService.updateProfile(owner.id, { billingDetails: 'Łódź 12\nनई दिल्ली' });
    await roomService.updateRoom(owner.id, roomId, { clientDetails: 'Ωmega & co\n東京 🙂 \u0000' });
    for (let day = 1; day <= 28; day += 1) await add(day, 45);
    await Session.updateMany({}, { $set: { summary: 'long '.repeat(40) } });
    const doc = renderReportPdf(
      toSharedReport(await report(), { note: '\u202e<b>hi</b>', includeAmounts: true }),
    );
    const chunks: Buffer[] = [];
    for await (const chunk of doc) chunks.push(chunk as Buffer);
    const pdf = Buffer.concat(chunks);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const pages = pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(pages).toBeGreaterThan(2);
    expect(pages).toBeLessThan(8);
  });
});

describe('shared links', () => {
  const tokenOf = (url: string) => url.split('/r/')[1];
  const open = (token: string) => request(app).get(`/api/v1/shared/${token}`);

  it('work without signing in and show nothing internal', async () => {
    const { owner, roomId, add } = await billedRoom(6100);
    await add(1, 60);
    const share = await shareService.createShare(owner.id, roomId, { ...april, note: 'hello' });
    const res = await open(tokenOf(share.url));
    expect(res.status).toBe(200);
    expect(res.headers['x-robots-tag']).toContain('noindex');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.report).toMatchObject({ note: 'hello', billing: null });
    for (const secret of [owner.id, roomId, owner.user.email, '6100', '"billable":true']) {
      expect(res.text).not.toContain(secret);
    }
  });

  it('include amounts only when asked to', async () => {
    const { owner, roomId, add } = await billedRoom(6000);
    await add(1, 60);
    const share = await shareService.createShare(owner.id, roomId, { ...april, includeAmounts: true });
    const { report } = (await open(tokenOf(share.url))).body;
    expect(report.billing.total).toBe(6000);
    const pdf = await request(app).get(`/api/v1/shared/${tokenOf(share.url)}/pdf`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });

  it('do not change after they are sent', async () => {
    const { owner, roomId, add } = await billedRoom(6000);
    const entry = await add(1, 60);
    const share = await shareService.createShare(owner.id, roomId, { ...april, includeAmounts: true });
    const before = (await open(tokenOf(share.url))).body;
    await sessionService.deleteEntry(owner.id, entry.id);
    expect((await open(tokenOf(share.url))).body).toEqual(before);
  });

  it('expire, can be turned off, and cannot be guessed', async () => {
    const { owner, roomId } = await billedRoom();
    const share = await shareService.createShare(owner.id, roomId, april);
    expect((await open(share.id)).status).toBe(404);
    expect((await open('x')).status).toBe(404);
    expect(JSON.stringify(await ReportShare.find().lean())).not.toContain(tokenOf(share.url));

    await ReportShare.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await open(tokenOf(share.url))).status).toBe(404);

    const other = await shareService.createShare(owner.id, roomId, april);
    await shareService.revokeShare(owner.id, roomId, other.id);
    expect((await open(tokenOf(other.url))).status).toBe(404);
  });

  it('count their views', async () => {
    const { owner, roomId } = await billedRoom();
    const { url } = await shareService.createShare(owner.id, roomId, april);
    await open(tokenOf(url));
    await open(tokenOf(url));
    expect(await shareService.listShares(owner.id, roomId)).toMatchObject([{ viewCount: 2 }]);
  });
});
