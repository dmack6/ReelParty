// Placeholder until Phase 3 builds the real home screen (create a party / paste a link).
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <h1 className="font-display text-6xl leading-none">ReelParty</h1>
      <p className="mt-4 text-muted">Backend&apos;s up. The app shows up in Phase 3.</p>
      <p className="mt-10 border-t border-line pt-4 font-mono text-sm text-faint">
        Setup check: <a className="text-muted underline decoration-line underline-offset-4 hover:text-ink" href="/api/health">/api/health</a>
      </p>
    </main>
  );
}
