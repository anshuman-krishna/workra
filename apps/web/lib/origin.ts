// empty means the api is on the same origin as the page, which is how the docker setup
// runs. set at build time.
const given =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000');

// version one wanted the /api/v1 at the end written out. it can stay.
export const API_ORIGIN = given && new URL(given).origin;
