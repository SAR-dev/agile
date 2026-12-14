// Vitest resolves the `server-only` package's client entry (which throws)
// because it does not apply the react-server condition. Alias it to this
// no-op in vitest.config.mts; Next.js keeps the real guard in builds.
export {};
