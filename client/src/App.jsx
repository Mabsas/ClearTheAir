import { Link, Route, Routes, useLocation } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Game from "./pages/Game.jsx";
import StaffRedeem from "./pages/StaffRedeem.jsx";

export default function App() {
  const { pathname } = useLocation();
  const isHome = pathname === "/";
  const isGameRoute = pathname === "/play";

  return (
    <div className={`app-shell${isGameRoute ? " app-shell-game" : ""}`}>
      {!isGameRoute && (
        <header className="site-header">
          <Link className="brand" to="/" aria-label="Clear the Air home">
            <span className="brand-symbol">✳</span>
            <span>
              CLEAR<span className="brand-light">THE AIR</span>
            </span>
          </Link>

          <nav className="header-nav" aria-label="Main navigation">
            {isHome && <a href="#how-it-works">The experience</a>}
            <span className="header-tag">
              LUNG PINBALL <i />
            </span>
            <Link className="header-play" to="/play">
              Play now <span aria-hidden="true">↗</span>
            </Link>
          </nav>
        </header>
      )}

      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/play" element={<Game />} />
          <Route path="/staff/redeem" element={<StaffRedeem />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>

      {!isGameRoute && (
        <footer>
          <span>CLEAR THE AIR</span>
          <i />
          AN INTERACTIVE LUNG-HEALTH EXPERIENCE
        </footer>
      )}
    </div>
  );
}