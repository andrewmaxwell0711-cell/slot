// V6 guide keno renderer: shows the server's drawn numbers, in draw order, as gold balls.
import { ballGraphic } from "./casinoGraphics.js";

export async function revealKenoBalls(container, drawnNumbers, options = {}) {
    container.textContent = "";
    const hits = new Set(options.hits || []);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.classList.contains("reduce-motion");
    for (const number of drawnNumbers) {
        if (!container.isConnected) return;
        const ball = document.createElement("img");
        ball.src = ballGraphic(number, hits.has(number) ? "#22a35a" : "#d4af37");
        ball.alt = hits.has(number) ? (window.t ? window.t("assets.keno_ball_hit", { n: number }) : "Drawn number " + number + ", hit") : (window.t ? window.t("assets.keno_ball", { n: number }) : "Drawn number " + number);
        ball.className = "crystal-keno-ball" + (hits.has(number) ? " hit" : "");
        container.appendChild(ball);
        if (!reduced) {
            ball.animate([
                { transform: "translateY(-30px) rotate(-90deg)", opacity: 0 },
                { transform: "translateY(0) rotate(0)", opacity: 1 }
            ], { duration: 300, easing: "ease-out" });
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }
}
