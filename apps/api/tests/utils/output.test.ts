import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/utils/csv.js';
import { attachment } from '../../src/utils/http.js';
import { loggablePath } from '../../src/utils/logger.js';

describe('csv', () => {
  const row = (...cells: Array<string | number | null>) => toCsv(['h'], [cells]).split('\r\n')[1];

  it('quotes what needs quoting', () => {
    expect(row('plain', 'a,b', 'say "hi"', 'two\nlines', null, 1.5)).toBe(
      'plain,"a,b","say ""hi""","two\nlines",,1.5',
    );
  });

  it('keeps spreadsheets from running a session note', () => {
    expect(row('=1+1', '+1', '-1', '@SUM(A1)', '\t=1')).toBe("'=1+1,'+1,'-1,'@SUM(A1),'\t=1");
    expect(row('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
  });
});

describe('download names', () => {
  it('cannot break out of the header', () => {
    const header = attachment('a"; filename=evil.exe\r\nX-Bad: 1');
    expect(header).not.toMatch(/[\r\n]/);
    expect(header.match(/"/g)).toHaveLength(2);
  });

  it('survives half a surrogate pair', () => {
    expect(() => attachment('broken \ud83d.txt')).not.toThrow();
  });
});

describe('logged paths', () => {
  it('leave out anything that would work as a key', () => {
    expect(loggablePath('/api/v1/shared/s3cret')).toBe('/api/v1/shared/[token]');
    expect(loggablePath('/api/v1/shared/s3cret/pdf?x=1')).toBe('/api/v1/shared/[token]/pdf');
    expect(loggablePath('/api/v1/files/local/k?sig=abc')).toBe('/api/v1/files/local/k');
  });
});
