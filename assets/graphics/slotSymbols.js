// V6 guide gemstone symbols, drawn on canvas (our own art). Used for Crystal Mines tiles and
// as the fallback if a slot symbol image fails to load. Cached per type.
const PALETTES = {
    diamond: ["#efffff", "#63c8ff", "#104f83"],
    ruby: ["#ffb0bc", "#e62e49", "#65091a"],
    emerald: ["#c1ffda", "#22bd75", "#064e30"],
    sapphire: ["#b4caff", "#3259ed", "#101c70"],
    amethyst: ["#efd0ff", "#9d43d6", "#421263"],
    gold: ["#fff1ad", "#d4a137", "#67400b"]
};
export const GEM_TYPES = Object.keys(PALETTES);
const cache = new Map();

export function gemstoneGraphic(type) {
    const colours = PALETTES[type];
    if (!colours) throw new Error("Unknown gemstone");
    if (cache.has(type)) return cache.get(type);
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    ctx.translate(256, 240);
    function facet(points, colour) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = colour;
        ctx.fill();
        ctx.strokeStyle = colours[0] + "80";
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    const [light, mid, dark] = colours;
    facet([[-180, -65], [-100, -150], [100, -150], [180, -65], [0, 205]], mid);
    facet([[-100, -150], [-55, -65], [55, -65], [100, -150]], light);
    facet([[-180, -65], [-55, -65], [0, 205]], dark);
    facet([[55, -65], [180, -65], [0, 205]], dark);
    facet([[-55, -65], [55, -65], [0, 205]], mid);
    facet([[-180, -65], [-100, -150], [-55, -65]], light);
    facet([[100, -150], [180, -65], [55, -65]], mid);
    const reflection = ctx.createLinearGradient(-150, -150, 100, 180);
    reflection.addColorStop(0, "#ffffffb0");
    reflection.addColorStop(0.3, "#ffffff20");
    reflection.addColorStop(1, "#ffffff00");
    facet([[-100, -150], [-55, -65], [0, 205]], reflection);
    const url = canvas.toDataURL("image/png");
    cache.set(type, url);
    return url;
}

// Map our slot symbol file names to a gemstone palette (fallback art only).
export function gemForSymbol(name) {
    const n = String(name || "").toLowerCase();
    if (n.includes("ruby")) return "ruby";
    if (n.includes("emerald") || n.includes("greentea")) return "emerald";
    if (n.includes("sapphire")) return "sapphire";
    if (n.includes("amethyst")) return "amethyst";
    if (n.includes("citrine") || n.includes("topaz") || n.includes("coin")) return "gold";
    return "diamond";
}
