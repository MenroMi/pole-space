/** A dependency the operation can't run without (e.g. the rate-limit store) is down. */
export const SERVICE_UNAVAILABLE = 'ServiceUnavailable';

/** The caller hit a rate limit. */
export const TOO_MANY_REQUESTS = 'TooManyRequests';

/** Credentials sign-in for an account whose email isn't verified yet. */
export const EMAIL_NOT_VERIFIED = 'EmailNotVerified';
