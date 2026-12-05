// Crystal Casino V8 bridge: builds the single app-wide audio helper on top of app.js's engine
// and exposes it to the classic scripts as window.CrystalAudio.
//   CrystalAudio.play(name)   // chip, card, wheelTick, ball, reelStop, kenoBall, button, result
//   CrystalAudio.syncSettings() // applies the Settings "Table ambience" switch
import { createCasinoAudio } from "./casinoAudio.js";

const cc = window.CrystalCasino;
if (cc && cc.audioHost) {
    const audio = createCasinoAudio(Object.assign({}, cc.audioHost, { sfx: cc.sfx }));
    const settings = () => (window.CrystalSettings ? window.CrystalSettings.load() : { ambience: false });
    const sync = () => audio.setAmbience(settings().ambience === true);

    // Settings screen: one extra switch (everything else is driven by the existing controls).
    const toggle = document.getElementById("set-ambience");
    const paint = () => { if (toggle) toggle.checked = settings().ambience === true; };
    if (toggle) {
        toggle.addEventListener("change", () => {
            if (!window.CrystalSettings) return;
            const next = window.CrystalSettings.load();
            next.ambience = toggle.checked;
            window.CrystalSettings.save(next);
            sync();
        });
        document.getElementById("btn-settings")?.addEventListener("click", paint);
        paint();
    }
    // Ambience (when enabled) starts after the first user gesture has unlocked the context.
    const unlock = () => { window.removeEventListener("pointerdown", unlock); if (settings().ambience === true) setTimeout(sync, 400); };
    window.addEventListener("pointerdown", unlock);

    window.CrystalAudio = { play: audio.play, setAmbience: audio.setAmbience, syncSettings: sync, isAmbienceOn: audio.isAmbienceOn, dispose: audio.dispose };
}
