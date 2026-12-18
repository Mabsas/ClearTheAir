import { Link } from "react-router-dom";

export default function Home() {
  return (
    <section className="page">
      <div className="eyebrow">An interactive lung-health game</div>
      <h1>Clear the air.<br />Play beyond limits.</h1>
      <p className="lead">
        Step up to the Lung Pinball challenge. Play, learn about everyday
        respiratory risks, and reach the event score target to earn a gift.
      </p>
      <div className="actions">
        <Link className="button" to="/play">Play the game</Link>
        <a className="button secondary" href="#how-it-works">How it works</a>
      </div>
      <div className="panel" id="how-it-works">
        <h2>How it works</h2>
        <p className="muted">
          Play as a guest. No account or phone number required. At the end,
          submit your name and score. A qualifying score of 15,000 or more
          unlocks a voucher that event staff can verify.
        </p>
      </div>
    </section>
  );
}
