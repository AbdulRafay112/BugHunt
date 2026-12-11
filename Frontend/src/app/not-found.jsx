import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="signal-app" data-palette="ice">
      <main className="page signal-page">
        <section className="signal-break-card" aria-labelledby="missing-heading">
          <p className="signal-eyebrow">Bug Hunt · Protocol Zero-G</p>
          <h2 id="missing-heading">Signal lost.</h2>
          <p className="signal-support">This page couldn’t be found.</p>
          <Link className="signal-primary" href="/">Return to team sign-in</Link>
        </section>
      </main>
    </div>
  );
}
