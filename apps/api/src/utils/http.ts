import type { Response } from 'express';
import { logger } from './logger.js';

// rfc 6266: a plain ascii name for old clients, the real one percent-encoded beside it.
// node refuses to send header bytes outside latin-1, so a file called "リスト.pdf" would
// otherwise be a 500.
export function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const encoded = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function reportFilename(roomName: string, range: { from: string; to: string }): string {
  return `${roomName} ${range.from} to ${range.to}`;
}

export function sendCsv(res: Response, name: string, csv: string): void {
  res
    .set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': attachment(`${name}.csv`),
    })
    .send(csv);
}

export function sendPdf(res: Response, name: string, doc: PDFKit.PDFDocument): void {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': attachment(`${name}.pdf`),
  });
  doc.on('error', (err: Error) => {
    logger.error({ err }, 'pdf failed');
    res.destroy();
  });
  doc.pipe(res);
}
