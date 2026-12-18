import { Link, Route, Routes } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Game from "./pages/Game.jsx";
import StaffRedeem from "./pages/StaffRedeem.jsx";

export default function App() {
  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" to="/">CLEAR THE AIR</Link>
        <span className="header-tag">LUNG PINBALL</span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/play" element={<Game />} />
          <Route path="/staff/redeem" element={<StaffRedeem />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
      <footer>Play for fun. Breathe easier. Learn as you play.</footer>
    </div>
  );
}
