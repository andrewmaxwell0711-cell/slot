// Underworld Empire story mode (I-slot): the owner's cinematic clips, branching scenes and the
// vault bonus presentation.
//
// Honesty rules this module keeps:
// * Story choices never call the server, never touch coins and never change a prize. They only pick the
//   next scene.
// * The vault bonus prize arrives inside the settled spin result (the server fixes it when
//   Empire Tokens land on reels 1, 3 and 5). The deposit boxes only choose which lid opens, and the screen says so; unpicked boxes
//   stay closed, so there is no "you could have won" reveal.
// * Clips can always be skipped, muted and replayed. With reduced motion nothing autoplays: the poster,
//   the spoken lines as text and a Play button are shown instead.

const BASE = new URL("../media/underworld/", import.meta.url).href;
const SEEN_KEY = "uw-story-seen";
const MUTE_KEY = "uw-story-muted";

export const CLIPS = {
  // The owner's Boss clip with its own voice, cut at 18.0 s, before the line starts to repeat. Cue times
  // follow the measured speech in the clip; the words are the owner's script.
  boss: { video: "boss.mp4", poster: "boss-poster.webp", label: "The Boss speaks to you from behind his desk in a dark office",
    cues: [[0.9, 2.7, "The Boss", "Welcome to my city."], [2.8, 5.2, "The Boss", "I hear you're looking for an opportunity."],
      [5.3, 9.4, "The Boss", "There are secrets buried in these streets, and everyone has a price."],
      [9.8, 11.9, "The Boss", "Tonight, you've got three choices."], [11.95, 16.1, "The Boss", "The club, the vault, or the streets."],
      [16.3, 18.1, "The Boss", "Make your move."]] },
  // The 60 s trailer (tools/underworld_trailer.py): subtitles are burned into the picture, so the cues only feed
  // the screen-reader live region and the reduced-motion transcript.
  trailer: { video: "trailer.mp4", poster: "trailer-poster.webp", burned: true,
    label: "Underworld Empire trailer: the city, the Boss, the club singer, real reel spins, the vault and the getaway",
    cues: [[5.3, 6.75, "The Boss", "Welcome to my city."], [6.9, 9.05, "The Boss", "Tonight, you've got three choices."],
      [9.05, 12.35, "The Boss", "The club, the vault, or the streets."], [13.35, 14.75, "The Boss", "Make your move."],
      [20.4, 24.7, "The singer", "Perhaps we can help each other."], [55.5, 60, "Title", "Underworld Empire. Every choice tells a story. Crystal Casino."]] },
  stage: { video: "stage.mp4", poster: "stage-poster.webp", label: "The singer performs on the club stage", cues: [] },
  club: { video: "club.mp4", poster: "club-poster.webp", label: "The singer leans in at the bar",
    cues: [[4.5, 10.5, "The singer", "Perhaps we can help each other."]] },
  vault: { video: "vault.mp4", poster: "vault-poster.webp", label: "The vault door swings open", cues: [] },
  getaway: { video: "getaway.mp4", poster: "getaway-poster.webp", label: "A burgundy car pulls away down a rain-soaked street", cues: [] },
};

const EXIT = { to: "exit", label: "Return to the slots" };
export const SCENES = {
  // First visit: the trailer, then straight into the Boss's introduction (Skip jumps to the Boss).
  trailer: { title: "Underworld Empire", clips: ["trailer"], next: "boss" },
  boss: { title: "The Boss's Office", clips: ["boss"], prompt: "The Boss waits for your answer.",
    choices: [{ to: "club", label: "Visit the Underground Club" }, { to: "vault", label: "Explore the Vault" }, { to: "getaway", label: "Take a drive through the city" }, EXIT] },
  club: { title: "The Underground Club", clips: ["stage", "club"], prompt: "She steps down from the stage and finds your table.",
    choices: [{ to: "ask", label: "Ask about the Boss" }, { to: "vault", label: "Explore the Vault" }, { to: "onward", label: "Continue the storyline" }, EXIT] },
  ask: { title: "A Word About the Boss", still: "club-still.webp",
    lines: [["The singer", "He built this city one favour at a time. Nobody remembers who asked first."],
      ["The singer", "He listens more than he talks. When he does talk, people move."],
      ["The singer", "If he sent you here, he already knows what you'll ask me."]],
    choices: [{ to: "boss", label: "Go back to the Boss" }, { to: "onward", label: "Continue the storyline" }, EXIT] },
  onward: { title: "The Matchbook", still: "club-still.webp",
    lines: [["The singer", "Take this. There's an address inside the cover."],
      ["You", "Down by the river. A car is waiting, engine running."],
      ["The singer", "Drive carefully. The rain turns the whole city into a mirror."]],
    choices: [{ to: "getaway", label: "Take the car" }, { to: "club", label: "Stay for one more song" }, EXIT] },
  vault: { title: "The Vault", clips: ["vault"], sealed: true,
    prompt: "Three deposit boxes sit on the marble. They open only in the vault bonus: land Empire Tokens on reels 1, 3 and 5 in one spin.",
    choices: [{ to: "getaway", label: "Take a drive through the city" }, { to: "boss", label: "Return to the Boss" }, EXIT] },
  getaway: { title: "The Getaway", clips: ["getaway"], prompt: "The city falls away in the mirror.",
    choices: [{ to: "boss", label: "Return to the Boss" }, { to: "club", label: "Visit the Underground Club" }, EXIT] },
};
export const CHAPTERS = [["trailer", "Trailer"], ["boss", "The Boss"], ["club", "The Club"], ["vault", "The Vault"], ["getaway", "The Getaway"]];

// Deposit boxes, cut from the owner's vault artwork: percent of the 720x900 backdrop, lid hinge as percent of the box.
const BOXES = [
  { left: 29.756, top: 55.612, width: 18.916, height: 9.524, hinge: 34.54 },
  { left: 50.584, top: 54.592, width: 18.916, height: 10.374, hinge: 33.51 },
  { left: 71.732, top: 55.357, width: 20.404, height: 9.609, hinge: 35.73 },
];

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function seenChapters() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch (e) { return new Set(); }
}
function markSeen(id) {
  try { const s = seenChapters(); s.add(id); localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch (e) { /* private mode */ }
}
// Settings master x music volume (the clips carry the score); a muted or zero setting starts the clips muted.
function settingsVolume() {
  try {
    const s = JSON.parse(localStorage.getItem("crystal-casino-settings-v12") || "{}");
    const master = s.master ?? 70, music = s.music === false ? 0 : (s.musicVolume ?? 55);
    return Math.max(0, Math.min(1, (master / 100) * Math.max(music / 100, 0.35)));
  } catch (e) { return 0.5; }
}

let cssLoaded = false;
function loadCss() {
  if (cssLoaded || document.querySelector('link[data-uw-story]')) return;
  cssLoaded = true;
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = new URL("./story.css", import.meta.url).href; l.dataset.uwStory = "";
  document.head.appendChild(l);
}

/**
 * createStory({ reduced, onOpen, onClose }) -> { play(sceneId), vaultBonus(v), close(), dispose(), isOpen() }
 * reduced(): true when the player asked for reduced motion.
 */
export function createStory(opts = {}) {
  loadCss();
  const reduced = () => !!(opts.reduced && opts.reduced());
  const el = document.createElement("div");
  el.className = "uw-story";
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-labelledby", "uw-story-title");
  el.innerHTML = `
    <div class="uw-frame">
      <div class="uw-blur" aria-hidden="true"></div>
      <video class="uw-video" playsinline webkit-playsinline preload="auto" disablepictureinpicture controlslist="nodownload noplaybackrate nofullscreen"></video>
      <div class="uw-still" hidden></div>
      <div class="uw-vault" hidden></div>
      <p class="uw-cap" aria-hidden="true" hidden><b></b><span></span></p>
      <div class="uw-tap" hidden><button type="button" class="uw-btn uw-play" data-uw="play">▶ Play clip</button></div>
    </div>
    <header class="uw-bar">
      <h2 id="uw-story-title"></h2>
      <div class="uw-ctl">
        <button type="button" class="uw-btn" data-uw="mute" aria-pressed="false">Mute</button>
        <button type="button" class="uw-btn" data-uw="replay">Replay</button>
        <button type="button" class="uw-btn" data-uw="skip">Skip</button>
        <button type="button" class="uw-btn uw-x" data-uw="close" aria-label="Close the story and return to the slots">✕</button>
      </div>
    </header>
    <div class="uw-panel" hidden></div>
    <p class="uw-sr" aria-live="polite"></p>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const video = $(".uw-video"), cap = $(".uw-cap"), panel = $(".uw-panel"), still = $(".uw-still"),
    vaultEl = $(".uw-vault"), tap = $(".uw-tap"), sr = $(".uw-sr"), blur = $(".uw-blur");
  let muted = localStorage.getItem(MUTE_KEY) === "1" || settingsVolume() === 0;
  let run = 0, scene = null, finishClip = null, finishLines = null, lastFocus = null, resumeOnShow = false, bonus = null;

  const syncMute = () => {
    video.muted = muted; video.volume = settingsVolume() || 0.5;
    const b = $('[data-uw="mute"]'); b.textContent = muted ? "Unmute" : "Mute"; b.setAttribute("aria-pressed", String(muted));
  };
  syncMute();

  function show() {
    if (!el.hidden) return;
    lastFocus = document.activeElement;
    el.hidden = false;
    document.documentElement.classList.add("uw-story-open");
    requestAnimationFrame(() => el.classList.add("is-in"));
    // Move focus into the dialog so keyboard and screen-reader users are inside it.
    const first = el.querySelector('[data-uw="skip"]:not([hidden])') || el.querySelector('[data-uw="close"]');
    if (first) first.focus({ preventScroll: true });
    opts.onOpen && opts.onOpen();
  }
  function close() {
    run++;
    if (finishClip) finishClip();
    if (bonus) { const b = bonus; bonus = null; b(); }
    video.pause(); video.removeAttribute("src"); video.load();
    el.classList.remove("is-in");
    el.hidden = true;
    panel.hidden = true; vaultEl.hidden = true; still.hidden = true;
    document.documentElement.classList.remove("uw-story-open");
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
    opts.onClose && opts.onClose();
  }

  // A short dip to black between scenes; none with reduced motion.
  async function dip(my) {
    if (reduced()) return;
    el.classList.add("is-dip");
    await wait(320);
    if (my === run) el.classList.remove("is-dip");
  }

  function setCue(c, t) {
    const cue = (c.cues || []).find(([a, b]) => t >= a && t < b);
    if (!cue) { cap.hidden = true; cap.dataset.cue = ""; return; }
    if (cap.dataset.cue === cue[3]) return;
    cap.dataset.cue = cue[3];
    if (c.burned) { cap.hidden = true; sr.textContent = `${cue[2]}: ${cue[3]}`; return; }
    cap.querySelector("b").textContent = cue[2];
    cap.querySelector("span").textContent = `“${cue[3]}”`;
    cap.hidden = false;
    sr.textContent = `${cue[2]}: ${cue[3]}`;
  }

  function playClip(name, my) {
    const c = CLIPS[name];
    blur.style.backgroundImage = `url("${BASE}${c.poster}")`;
    video.poster = BASE + c.poster;
    video.src = BASE + c.video;
    video.setAttribute("aria-label", c.label);
    video.hidden = false; still.hidden = true; vaultEl.hidden = true; cap.hidden = true; tap.hidden = true;
    el.dataset.clip = name; el.dataset.state = "playing";
    $('[data-uw="skip"]').hidden = false;
    syncMute();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return; done = true; finishClip = null;
        video.ontimeupdate = video.onended = video.onerror = null;
        video.pause(); cap.hidden = true; tap.hidden = true;
        resolve();
      };
      finishClip = finish;
      video.ontimeupdate = () => setCue(c, video.currentTime);
      video.onended = finish;
      video.onerror = finish; // a missing or undecodable clip never blocks the story or a bonus
      if (reduced()) {
        // Nothing moves on its own: poster, the spoken lines as text, and the player's choice to play.
        video.removeAttribute("autoplay");
        sr.textContent = c.label + ". " + (c.cues || []).map((q) => `${q[2]}: ${q[3]}`).join(" ");
        tap.hidden = false;
        if (c.cues && c.cues.length) { cap.querySelector("b").textContent = c.cues[0][2]; cap.querySelector("span").textContent = c.cues.map((q) => `“${q[3]}”`).join(" "); cap.hidden = false; }
        return;
      }
      const p = video.play();
      if (p && p.catch) p.catch(() => {
        if (my !== run || done) return;
        // Autoplay with sound refused: play muted rather than not at all; Unmute is one tap away.
        muted = true; syncMute();
        video.play().catch(() => { if (!done) tap.hidden = false; });
      });
    });
  }

  function showLines(sc, my) {
    video.pause(); video.hidden = true; vaultEl.hidden = true;
    still.hidden = false;
    still.style.backgroundImage = `url("${BASE}${sc.still}")`;
    blur.style.backgroundImage = `url("${BASE}${sc.still}")`;
    el.dataset.state = "lines";
    $('[data-uw="skip"]').hidden = false;
    return new Promise((resolve) => {
      let i = 0;
      const finish = () => { finishLines = null; resolve(); };
      finishLines = finish;
      const step = () => {
        if (my !== run) return finish();
        if (i >= sc.lines.length) return finish();
        const [who, text] = sc.lines[i++];
        panel.innerHTML = `<p class="uw-line"><b>${esc(who)}</b><span>“${esc(text)}”</span></p>
          <div class="uw-choices"><button type="button" class="uw-btn uw-next" data-uw="next">${i < sc.lines.length ? "Next" : "Continue"}</button></div>`;
        panel.hidden = false;
        sr.textContent = `${who}: ${text}`;
        panel.querySelector('[data-uw="next"]').addEventListener("click", step, { once: true });
        panel.querySelector('[data-uw="next"]').focus();
      };
      step();
    });
  }

  function vaultStage({ sealed }) {
    video.pause(); video.hidden = true; still.hidden = true;
    blur.style.backgroundImage = `url("${BASE}backdrop.webp")`;
    vaultEl.innerHTML = `<div class="uw-vault-stage" style="background-image:url('${BASE}backdrop.webp')">${BOXES.map((b, i) => `
      <button type="button" class="uw-box ng-safe" data-i="${i}" ${sealed ? "disabled" : ""}
        style="left:${b.left}%;top:${b.top}%;width:${b.width}%;height:${b.height}%;--hinge:${b.hinge}%"
        aria-label="Deposit box ${i + 1}${sealed ? ", sealed" : ""}">
        <i class="uw-glow" aria-hidden="true"></i>
        <img class="uw-body" src="${BASE}box${i}-body.webp" alt="" draggable="false">
        <img class="uw-lid" src="${BASE}box${i}-lid.webp" alt="" draggable="false">
      </button>`).join("")}</div>`;
    vaultEl.hidden = false;
    vaultEl.classList.toggle("is-sealed", !!sealed);
    el.dataset.state = sealed ? "sealed" : "pick";
    return vaultEl;
  }

  function showChoices(sc) {
    el.dataset.state = "choices";
    $('[data-uw="skip"]').hidden = true;
    panel.innerHTML = `${sc.prompt ? `<p class="uw-prompt">${esc(sc.prompt)}</p>` : ""}
      <div class="uw-choices">${sc.choices.map((c) => `<button type="button" class="uw-btn uw-choice" data-uw-go="${c.to}">${esc(c.label)}</button>`).join("")}</div>
      <p class="uw-note">Story scenes never change prizes. Every spin and the vault prize come from the server.</p>`;
    panel.hidden = false;
    panel.querySelector(".uw-choice").focus();
  }

  async function play(id) {
    if (id === "exit") return close();
    const sc = SCENES[id];
    if (!sc) return;
    show();
    const my = ++run;
    if (finishClip) finishClip();
    if (finishLines) finishLines();
    scene = id;
    el.dataset.scene = id;
    $("#uw-story-title").textContent = sc.title;
    panel.hidden = true;
    markSeen(id);
    await dip(my);
    if (my !== run) return;
    if (sc.clips) {
      for (const c of sc.clips) { await playClip(c, my); if (my !== run) return; }
    } else if (sc.lines) {
      await showLines(sc, my);
      if (my !== run) return;
    }
    if (sc.next) { play(sc.next); return; }
    if (sc.sealed) vaultStage({ sealed: true });
    showChoices(sc);
  }

  // The vault bonus of a settled spin. Resolves once the server's prize has been shown and the player
  // moves on; the story then continues to the getaway on its own (or closes, if they chose the slots).
  async function vaultBonus(v) {
    show();
    const my = ++run;
    scene = "vault";
    el.dataset.scene = "vault-bonus";
    $("#uw-story-title").textContent = "The Vault";
    panel.hidden = true;
    await dip(my);
    if (my === run) await playClip("vault", my);
    if (my !== run) return;
    $('[data-uw="skip"]').hidden = true;
    const stage = vaultStage({ sealed: false });
    panel.innerHTML = `<p class="uw-prompt">Pick a deposit box. Your prize was fixed by the server when the bonus triggered.</p>`;
    panel.hidden = false;
    stage.querySelector(".uw-box").focus();
    const picked = await new Promise((resolve) => {
      bonus = () => resolve(-1);
      stage.querySelectorAll(".uw-box").forEach((b) => b.addEventListener("click", () => resolve(Number(b.dataset.i)), { once: true }));
    });
    bonus = null;
    if (picked < 0 || my !== run) return; // closed mid-bonus: the spin still settles from the server result
    const box = stage.querySelectorAll(".uw-box")[picked];
    stage.querySelectorAll(".uw-box").forEach((b) => { b.disabled = true; if (b !== box) b.classList.add("is-dim"); });
    const b = BOXES[picked];
    stage.querySelector(".uw-vault-stage").style.transformOrigin = `${b.left + b.width / 2}% ${b.top + b.height / 2}%`;
    el.dataset.state = "opening";
    vaultEl.classList.add("is-zoom");
    box.classList.add("is-open");
    await wait(reduced() ? 0 : 1500);
    if (my !== run) return;
    el.dataset.state = "prize";
    const TIER = { mini: "Mini", major: "Major", grand: "Grand" };
    const title = v.jackpot ? `${TIER[v.jackpot] || v.jackpot} Empire Jackpot` : `Vault prize: ${esc(v.mult)}× stake`;
    const table = (v.table || []).map((t) => (t.jackpot ? `${TIER[t.jackpot] || t.jackpot} jackpot` : `${t.mult}×`)
      + ` (${(t.chance * 100).toFixed(t.chance < 0.05 ? 1 : 0)}%)`).join(" · ");
    panel.innerHTML = `<h3 class="uw-prize-h">${title}</h3>
      <p class="uw-prize" data-uw-prize>${fmt(v.coins)} coins</p>
      <p class="uw-note">The server fixed this prize when Empire Tokens landed on reels 1, 3 and 5. Every box held the same prize; your pick only chose which lid opens.
      ${v.jackpot ? "A jackpot pays your stake's share of its pool (a full share at the maximum stake). " : ""}Possible prizes: ${esc(table)}.</p>
      <div class="uw-choices"><button type="button" class="uw-btn uw-choice" data-uw-go="getaway">Continue: the getaway</button>
      <button type="button" class="uw-btn uw-choice" data-uw-go="exit">Return to the slots</button></div>`;
    sr.textContent = `${v.jackpot ? title : `Vault prize: ${v.mult} times your stake`}, ${fmt(v.coins)} coins.`;
    panel.querySelector(".uw-choice").focus();
    // The caller settles the spin as soon as the prize is on screen; the choice only picks the next scene.
  }

  el.addEventListener("click", (e) => {
    const go = e.target.closest("[data-uw-go]");
    if (go) { play(go.dataset.uwGo); return; }
    const act = e.target.closest("[data-uw]") && e.target.closest("[data-uw]").dataset.uw;
    if (act === "close") close();
    else if (act === "mute") { muted = !muted; try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (err) { /* private mode */ } syncMute(); }
    else if (act === "skip") { if (finishClip) finishClip(); else if (finishLines) finishLines(); }
    else if (act === "replay") { if (el.dataset.scene === "vault-bonus") play("vault"); else if (scene) play(scene); }
    else if (act === "play") { tap.hidden = true; cap.hidden = true; video.play().catch(() => { tap.hidden = false; }); }
  });
  const onEsc = (e) => { if (e.key === "Escape" && !el.hidden) { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onEsc, true);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Tab") { // keep focus inside the dialog
      const f = [...el.querySelectorAll("button:not([disabled]):not([hidden])")].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  // Android pause / app switch: stop the clip and its sound, pick it up again on return.
  const onVis = () => {
    if (document.hidden) { resumeOnShow = !video.paused && !el.hidden; video.pause(); }
    else if (resumeOnShow) { resumeOnShow = false; video.play().catch(() => { tap.hidden = false; }); }
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    play, vaultBonus, close,
    isOpen: () => !el.hidden,
    dispose() { close(); document.removeEventListener("visibilitychange", onVis); document.removeEventListener("keydown", onEsc, true); el.remove(); },
  };
}
