export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new AppError(400, 'bad_request', message);
export const unauthorized = (message = 'unauthorized') =>
  new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'forbidden') => new AppError(403, 'forbidden', message);
export const notFound = (message = 'not found') => new AppError(404, 'not_found', message);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const tooMany = (message: string, details?: unknown) =>
  new AppError(429, 'rate_limited', message, details);

export const isDuplicateKey = (err: unknown) => (err as { code?: number }).code === 11000;
