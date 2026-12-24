// empty means the api is on the same origin as the page, which is how the docker setup
// runs. set at build time.
export const API_ORIGIN =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000');
