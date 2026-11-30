/** Emails are stored lowercased, so every lookup must normalize the same way. */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
