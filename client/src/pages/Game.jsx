import { useEffect, useRef } from "react";
import { mountLungPinball } from "../game/gameEngine.js";
import { gameMarkup } from "../game/gameMarkup.js";
import "../game/game.css";

export default function Game() {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    root.innerHTML = gameMarkup;

    const disposeGame = mountLungPinball(root);

    return () => {
      disposeGame();
      root.innerHTML = "";
    };
  }, []);

  return <div className="pinball-root" ref={rootRef} />;
}