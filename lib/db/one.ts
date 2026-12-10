/** Awaits a query and returns its first row, if any — the services' `one` helper. */
export async function one<T>(query: Promise<T[]>): Promise<T | undefined> {
  return (await query)[0];
}
