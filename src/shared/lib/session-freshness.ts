/**
 * True when the session signed in before the last password change, so it must no longer act as the user.
 * Tokens issued before `authTime` existed carry none and count as older.
 */
export function signedInBeforePasswordChange(
  authTime: number | undefined,
  passwordChangedAt: Date | null | undefined,
): boolean {
  return !!passwordChangedAt && (authTime ?? 0) < passwordChangedAt.getTime();
}
