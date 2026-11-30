/** A dependency the operation can't run without (e.g. the rate-limit store) is down. */
export const SERVICE_UNAVAILABLE = 'ServiceUnavailable';

/** The caller hit a rate limit. */
export const TOO_MANY_REQUESTS = 'TooManyRequests';
