// where to go after signing in. only ever somewhere on this site: "//evil.com" and
// "/\evil.com" both look like paths and aren't.
export function safeNext(next: string | null, origin: string): string {
  const url = next === null ? null : URL.parse(next, origin);
  if (!url || url.origin !== origin || url.pathname.startsWith('//')) return '/today';
  return url.pathname + url.search;
}
