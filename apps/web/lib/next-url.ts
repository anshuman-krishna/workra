function parse(next: string, origin: string): URL | null {
  try {
    return new URL(next, origin);
  } catch {
    return null;
  }
}

// where to go after signing in. only ever somewhere on this site: "//evil.com" and
// "/\evil.com" both look like paths and aren't.
export function safeNext(next: string | null, origin: string): string {
  const url = next ? parse(next, origin) : null;
  if (!url || url.origin !== origin || url.pathname.startsWith('//')) return '/today';
  return url.pathname + url.search;
}
