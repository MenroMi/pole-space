/** bcrypt cost for every stored password; raising it means regenerating DUMMY_PASSWORD_HASH too. */
export const BCRYPT_COST = 10;

// Compared against when the account has no password, so sign-in takes as long as for a real one.
// It's a hash of random bytes nobody kept, and a match still signs no one in.
export const DUMMY_PASSWORD_HASH = '$2b$10$gkIsfsDvTvoj44BHr63dP.RRTKmq7h57Z5DNH0tJV271fMF4lWHcK';
