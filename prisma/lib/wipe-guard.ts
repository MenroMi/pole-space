type WipeTarget = {
  databaseUrl: string;
  prodDatabaseUrl?: string;
  confirmHost?: string;
};

function hostOf(url: string, name: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    throw new Error(`${name} is not a valid connection URL`);
  }
}

// Neon serves one endpoint on two hosts (direct and `-pooler`), so both must count as the same database.
function endpointOf(host: string): string {
  const [first, ...rest] = host.split('.');
  return [first.replace(/-pooler$/, ''), ...rest].join('.');
}

/** Throws unless the database is not prod and its host was confirmed by name; returns the host. */
export function assertSafeToWipe({
  databaseUrl,
  prodDatabaseUrl,
  confirmHost,
}: WipeTarget): string {
  const host = hostOf(databaseUrl, 'DATABASE_URL');

  if (
    prodDatabaseUrl &&
    endpointOf(host) === endpointOf(hostOf(prodDatabaseUrl, 'PROD_DATABASE_URL'))
  ) {
    throw new Error(`Refusing to wipe ${host}: DATABASE_URL points at the production database.`);
  }
  if (confirmHost !== host) {
    throw new Error(
      `This wipes all moves, progress and favourites on ${host}. Re-run with SEED_CONFIRM_HOST=${host} to confirm.`,
    );
  }
  return host;
}
