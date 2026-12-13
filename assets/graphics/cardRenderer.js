// V6 guide card renderer. Hidden cards are drawn from the shared back only; their rank/suit
// is never read, so a face-down card can't leak what the server hasn't revealed.
import { cardGraphic } from "./casinoGraphics.js";

export function renderCard(rank, suit, hidden = false) {
    const card = document.createElement("div");
    card.className = "crystal-card";
    const image = document.createElement("img");
    image.src = hidden ? cardGraphic(null, null, true) : cardGraphic(rank, suit);
    image.alt = hidden ? (window.t ? window.t("casino.face_down_card") : "Face-down card") : (window.t ? window.t("casino.of", { rank: rank, suit: suit }) : `${rank} of ${suit}`);
    image.draggable = false;
    card.appendChild(image);
    return card;
}

export async function dealCards(container, cards, delay = 120) {
    container.textContent = "";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const data of cards) {
        if (!container.isConnected) return;
        const card = renderCard(data.rank, data.suit, data.hidden);
        container.appendChild(card);
        if (!reduced) {
            card.animate([
                { transform: "translate(70px,-50px) rotate(-15deg)", opacity: 0 },
                { transform: "translate(0,0) rotate(0)", opacity: 1 }
            ], { duration: 280, easing: "ease-out" });
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }
}
