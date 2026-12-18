import { Link } from "react-router-dom";

function LungArtwork() {
  return (
    <div className="lung-art" aria-label="Abstract illustration of human lungs" role="img">
      <div className="lung-art__orbit lung-art__orbit--one" />
      <div className="lung-art__orbit lung-art__orbit--two" />
      <svg className="lung-art__svg" viewBox="0 0 520 560" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="lungLeft" x1="110" y1="120" x2="250" y2="440" gradientUnits="userSpaceOnUse">
            <stop stopColor="#B7F4E6" />
            <stop offset="1" stopColor="#37BFA5" />
          </linearGradient>
          <linearGradient id="lungRight" x1="260" y1="100" x2="410" y2="450" gradientUnits="userSpaceOnUse">
            <stop stopColor="#D7FFF3" />
            <stop offset="1" stopColor="#65D8C1" />
          </linearGradient>
        </defs>
        <path d="M248 64v126c-26-29-54-38-82-25-48 22-89 98-101 181-12 83 18 132 73 132 47 0 89-35 110-88V64Z" fill="url(#lungLeft)" fillOpacity=".92" />
        <path d="M272 64v126c26-29 54-38 82-25 48 22 89 98 101 181 12 83-18 132-73 132-47 0-89-35-110-88V64Z" fill="url(#lungRight)" fillOpacity=".9" />
        <path d="M260 48v228m0-142-68 83m68-83 68 83m-68-21-93 83m93-83 93 83" stroke="#E7FFF8" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M260 276v115" stroke="#E7FFF8" strokeWidth="15" strokeLinecap="round" />
        <path d="M130 300c27-42 55-59 82-50m-96 112c34-25 61-33 91-25m182-37c-27-42-55-59-82-50m96 112c-34-25-61-33-91-25" stroke="#E8FFF8" strokeOpacity=".6" strokeWidth="8" strokeLinecap="round" />
        <circle cx="119" cy="174" r="8" fill="#C9FFF0" /><circle cx="406" cy="132" r="6" fill="#C9FFF0" />
        <circle cx="440" cy="354" r="10" fill="#8CE9D4" /><circle cx="79" cy="386" r="7" fill="#8CE9D4" />
      </svg>
      <div className="lung-art__label lung-art__label--top"><span /> BREATHE BETTER</div>
      <div className="lung-art__label lung-art__label--bottom">AWARENESS IN EVERY GAME</div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="home-page">
      <section className="home-hero">
        <div className="home-copy">
          <div className="home-kicker"><span className="pulse-dot" /> AN INTERACTIVE LUNG-HEALTH CHALLENGE</div>
          <h1>Every breath<br />has a <span>story.</span></h1>
          <p className="home-lead">
            Step into Lung Pinball. Hit the targets, build your score, and discover
            the everyday factors that can affect the air we breathe.
          </p>
          <div className="home-actions">
            <Link className="home-play-button" to="/play">Enter the game <span aria-hidden="true">↗</span></Link>
            <a className="home-text-link" href="#how-it-works">Discover the challenge <span aria-hidden="true">↓</span></a>
          </div>
          <div className="home-proof">
            <div className="proof-mark">01</div>
            <div><strong>Play. Learn. Take a breath.</strong><small>A quick arcade experience with a real-world message.</small></div>
          </div>
        </div>
        <div className="home-visual">
          <div className="visual-glow" />
          <LungArtwork />
          <div className="floating-note floating-note--left"><span className="note-dot" /> KNOW THE RISKS</div>
          <div className="floating-note floating-note--right"><strong>5</strong><span>risk factors<br />to discover</span></div>
          <div className="visual-caption">LUNG PINBALL <span>•</span> THE AWARENESS EDITION</div>
        </div>
        <div className="hero-index"><span>01</span><i /> 03</div>
      </section>

      <section className="home-stats" aria-label="Game highlights">
        <div><span className="stat-label">THE CHALLENGE</span><strong>3 <small>balls</small></strong><span className="stat-caption">Make every shot count</span></div>
        <div><span className="stat-label">DISCOVER</span><strong>05 <small>risks</small></strong><span className="stat-caption">Learn what affects our lungs</span></div>
        <div className="stat-prize"><span className="stat-label">GIFT VOUCHER TARGET</span><strong>20,000 <small>pts</small></strong><span className="stat-caption">Reach the score to qualify</span></div>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="section-heading">
          <div><div className="home-kicker">YOUR NEXT FEW MINUTES</div><h2>Simple to start.<br /><span>Worth remembering.</span></h2></div>
          <p>No sign-up. No complicated setup. Just jump in, enjoy the game, and take away something useful about lung health.</p>
        </div>
        <div className="steps-grid">
          <article className="step-card"><span className="step-number">01 / PLAY</span><div className="step-icon">↗</div><h3>Launch in</h3><p>Start as a guest and get straight to the pinball table.</p></article>
          <article className="step-card"><span className="step-number">02 / DISCOVER</span><div className="step-icon">◎</div><h3>Know the risks</h3><p>Explore common factors that can affect respiratory health.</p></article>
          <article className="step-card"><span className="step-number">03 / SCORE</span><div className="step-icon">✳</div><h3>Reach the target</h3><p>Submit your score. Reach 20,000 points to qualify for a gift voucher.</p></article>
        </div>
      </section>
      <section className="home-bottom-cta"><div><span className="home-kicker">READY WHEN YOU ARE</span><h2>Take your shot.</h2></div><Link className="home-play-button" to="/play">Play Lung Pinball <span aria-hidden="true">↗</span></Link></section>
    </div>
  );
}
