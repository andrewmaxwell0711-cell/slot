// V61: local, read-only navigation. No game, wallet or server calls.
const normalize = (value) => String(value == null ? "" : value).normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();

export function filterCatalogue(entries, query = "", category = "") {
  const tokens = normalize(query).split(" ").filter(Boolean);
  return entries.filter((entry) => {
    if (category && entry.category !== category) return false;
    const haystack = normalize([entry.name, entry.id, entry.description, entry.category].join(" "));
    return tokens.every((token) => haystack.includes(token));
  });
}

export function mountCatalogue(lobby) {
  const form = lobby.querySelector("#v61-catalogue");
  const grid = lobby.querySelector("#lobby-grid");
  if (!form || !grid) return () => {};
  const search = form.querySelector("#v61-search");
  const category = form.querySelector("#v61-category");
  const clear = form.querySelector("#v61-clear");
  const status = form.querySelector("#v61-count");
  const empty = lobby.querySelector("#v61-empty");

  function apply() {
    // casino.js owns and rebuilds the catalogue. Filter, never replace its links.
    const sections = Array.from(grid.querySelectorAll(".lobby-cat"));
    if (!sections.length) return;
    const entries = sections.flatMap((section) => {
      const group = section.querySelector(".cat-label");
      const label = group ? group.textContent.trim() : "";
      return Array.from(section.querySelectorAll(".lobby-tile[data-game]")).map((tile) => ({
        id: tile.dataset.game,
        name: (tile.querySelector(".tile-copy h3") || tile).textContent,
        description: (tile.querySelector(".tile-copy p") || { textContent: "" }).textContent,
        category: label,
        tile
      }));
    });
    const matches = new Set(filterCatalogue(entries, search.value, category.value).map((item) => item.tile));
    const filtered = !!(search.value.trim() || category.value);
    entries.forEach((entry) => { entry.tile.hidden = !matches.has(entry.tile); });
    sections.forEach((section) => {
      section.hidden = !Array.from(section.querySelectorAll(".lobby-tile[data-game]")).some((tile) => matches.has(tile));
    });
    // Recent games are a separate duplicate row, so omit them from filtered results and counts.
    const recent = grid.querySelector(".recent-row");
    if (recent) recent.hidden = filtered;
    empty.hidden = matches.size > 0;
    const next = matches.size + " of " + entries.length + " games";
    if (status.textContent !== next) status.textContent = next;
    clear.disabled = !filtered;
  }

  const submit = (event) => { event.preventDefault(); apply(); };
  const reset = () => { search.value = ""; category.value = ""; apply(); search.focus(); };
  search.addEventListener("input", apply);
  category.addEventListener("change", apply);
  clear.addEventListener("click", reset);
  form.addEventListener("submit", submit);
  const observer = new MutationObserver(apply);
  observer.observe(grid, { childList: true });
  apply();

  return () => {
    observer.disconnect();
    search.removeEventListener("input", apply);
    category.removeEventListener("change", apply);
    clear.removeEventListener("click", reset);
    form.removeEventListener("submit", submit);
  };
}

if (typeof document !== "undefined") {
  const lobby = document.getElementById("lobby");
  if (lobby) mountCatalogue(lobby);
}
