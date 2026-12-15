import Link from "next/link";

export default function ReplayNotFound() {
  return (
    <main className="content-wrap error-screen not-found-screen">
      <h1>This research replay is unavailable.</h1>
      <p>Shared replays can expire or be removed. You can ask the person who shared it for a new link, or browse public evidence without signing in.</p>
      <div className="error-actions">
        <Link className="primary-link" href="/evidence">See public evidence <span aria-hidden="true">↗</span></Link>
        <Link className="secondary-link" href="/">Back to Tidelight <span aria-hidden="true">↗</span></Link>
      </div>
    </main>
  );
}
