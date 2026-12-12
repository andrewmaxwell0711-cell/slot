// Crystal Casino V6 unified graphics: our own canvas-drawn cards, chips, keno balls.
// Adapted from the V6 guide: COINS (never "credits"/cash), accepts the server's card objects
// ("hearts"/"spades"... as well as H/D/C/S), and every image is cached per key so each face
// is drawn once per session. Face-down cards carry no rank or suit: the back is one shared image.
const SUITS = { H: "♥", D: "♦", C: "♣", S: "♠" };
const SUIT_KEYS = { hearts: "H", diamonds: "D", clubs: "C", spades: "S", h: "H", d: "D", c: "C", s: "S" };
const GOLD = "#d4af37";
const cache = new Map();

function canvas(width, height) {
    const element = document.createElement("canvas");
    element.width = width;
    element.height = height;
    return element;
}

function rounded(ctx, x, y, w, h, radius) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, radius);
    else ctx.rect(x, y, w, h);
}

function cached(key, create) {
    if (!cache.has(key)) cache.set(key, create());
    return cache.get(key);
}

export function suitKey(suit) {
    if (SUITS[suit]) return suit;
    return SUIT_KEYS[String(suit || "").toLowerCase()] || null;
}

// HIGH-RESOLUTION PLAYING CARDS (512x720). hidden = the shared Crystal back.
export function cardGraphic(rank, suit, hidden = false) {
    const s = hidden ? null : suitKey(suit);
    if (!hidden && !s) throw new Error("Invalid card suit");
    const key = hidden ? "card-back" : `card-${rank}-${s}`;
    return cached(key, () => {
        const image = canvas(512, 720);
        const ctx = image.getContext("2d");
        const background = ctx.createLinearGradient(0, 0, 512, 720);
        background.addColorStop(0, "#ffffff");
        background.addColorStop(0.6, "#f8f4e9");
        background.addColorStop(1, "#d8d2c4");
        rounded(ctx, 8, 8, 496, 704, 28);
        ctx.fillStyle = background;
        ctx.fill();
        ctx.strokeStyle = "#b6aa8d";
        ctx.lineWidth = 4;
        ctx.stroke();
        if (hidden) {
            rounded(ctx, 24, 24, 464, 672, 18);
            const back = ctx.createLinearGradient(0, 0, 512, 720);
            back.addColorStop(0, "#211d16");
            back.addColorStop(0.5, "#080808");
            back.addColorStop(1, "#302719");
            ctx.fillStyle = back;
            ctx.fill();
            ctx.strokeStyle = GOLD;
            ctx.lineWidth = 5;
            ctx.stroke();
            ctx.save();
            ctx.clip();
            ctx.strokeStyle = "#b8924640";
            ctx.lineWidth = 2;
            for (let i = -720; i < 1000; i += 32) {
                ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 720, 720); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - 720, 720); ctx.stroke();
            }
            ctx.restore();
            ctx.fillStyle = GOLD;
            ctx.font = "bold 180px Georgia";
            ctx.textAlign = "center";
            ctx.fillText("♛", 256, 380);
            ctx.font = "bold 32px Georgia";
            ctx.fillText("CRYSTAL", 256, 455);
            ctx.fillText("CASINO", 256, 495);
        } else {
            const red = s === "H" || s === "D";
            ctx.fillStyle = red ? "#a41124" : "#111217";
            ctx.textAlign = "center";
            const corner = () => {
                ctx.font = String(rank).length > 1 ? "bold 66px Georgia" : "bold 78px Georgia";
                ctx.fillText(String(rank), 65, 100);
                ctx.font = "68px Georgia";
                ctx.fillText(SUITS[s], 65, 175);
            };
            corner();
            ctx.save();
            ctx.translate(512, 720);
            ctx.rotate(Math.PI);
            corner();
            ctx.restore();
            ctx.font = "280px Georgia";
            ctx.fillText(SUITS[s], 256, 430);
            ctx.font = "bold 70px Georgia";
            ctx.fillText(String(rank), 256, 520);
        }
        return image.toDataURL("image/png");
    });
}

// CASINO CHIPS (512x512). The rim text says COINS: virtual coins, no cash value.
export function chipGraphic(value, colour = "#141414") {
    return cached(`chip-${value}-${colour}`, () => {
        const image = canvas(512, 512);
        const ctx = image.getContext("2d");
        const cx = 256, cy = 248;
        function circle(radius, fill) {
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
        }
        ctx.shadowColor = "#0009";
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 12;
        circle(235, "#080808");
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        circle(226, colour);
        for (let i = 0; i < 12; i++) {
            const angle = i * Math.PI / 6;
            ctx.beginPath();
            ctx.arc(cx, cy, 225, angle - 0.10, angle + 0.10);
            ctx.arc(cx, cy, 183, angle + 0.10, angle - 0.10, true);
            ctx.closePath();
            ctx.fillStyle = "#eee0ba";
            ctx.fill();
        }
        circle(177, "#bd984b");
        circle(167, "#111111");
        circle(152, "#292929");
        const shine = ctx.createRadialGradient(180, 100, 10, 256, 248, 225);
        shine.addColorStop(0, "#ffffff45");
        shine.addColorStop(1, "#00000020");
        circle(225, shine);
        ctx.fillStyle = "#f8e7b4";
        ctx.textAlign = "center";
        ctx.font = String(value).length > 3 ? "bold 66px Georgia" : "bold 76px Georgia";
        ctx.fillText(String(value), cx, cy + 20);
        ctx.font = "bold 22px Georgia";
        ctx.fillText("CRYSTAL CASINO", cx, cy - 70);
        ctx.font = "bold 24px Georgia";
        ctx.fillText((window.t ? window.t("ui.coins") : "COINS"), cx, cy + 75);
        return image.toDataURL("image/png");
    });
}

// KENO BALLS (256x256).
export function ballGraphic(number, colour = "#d4af37") {
    return cached(`ball-${number}-${colour}`, () => {
        const image = canvas(256, 256);
        const ctx = image.getContext("2d");
        const material = ctx.createRadialGradient(78, 65, 8, 128, 128, 122);
        material.addColorStop(0, "#ffffff");
        material.addColorStop(0.18, colour);
        material.addColorStop(0.65, colour);
        material.addColorStop(1, "#16120c");
        ctx.beginPath();
        ctx.arc(128, 128, 116, 0, Math.PI * 2);
        ctx.fillStyle = material;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(128, 128, 67, 0, Math.PI * 2);
        ctx.fillStyle = "#fff9e8";
        ctx.fill();
        ctx.strokeStyle = "#927239";
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = "#141414";
        ctx.font = "bold 70px Georgia";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(number), 128, 132);
        return image.toDataURL("image/png");
    });
}

export function clearGraphicsCache() {
    cache.clear();
}
