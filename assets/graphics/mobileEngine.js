// Crystal Casino V7 — mobile app controller (guide section 6).
// Sets --app-height (visual viewport) and casino-landscape / casino-portrait /
// casino-standalone classes on <html>; keeps the install prompt for a later, user-initiated
// install; fullscreen and short haptics helpers (haptics respect reduced motion).

export function createMobileEngine() {
    const root = document.documentElement;
    let installPrompt = null;
    let frame = 0;

    function updateViewport() {
        frame = 0;
        const viewport = window.visualViewport;
        const height = viewport?.height || window.innerHeight;
        root.style.setProperty("--app-height", `${Math.round(height)}px`);
        root.classList.toggle("casino-landscape", window.innerWidth > window.innerHeight);
        root.classList.toggle("casino-portrait", window.innerHeight >= window.innerWidth);
        root.classList.toggle("casino-standalone",
            window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true);
    }
    // Coalesce resize bursts (keyboard, URL bar) into one update per frame.
    function queueUpdate() {
        if (!frame) frame = requestAnimationFrame(updateViewport);
    }

    function onInstallPrompt(event) {
        event.preventDefault(); // we never auto-prompt; install() must come from a tap
        installPrompt = event;
    }
    function onInstalled() {
        installPrompt = null;
        updateViewport();
    }

    async function install() {
        if (!installPrompt) return false;
        const prompt = installPrompt;
        installPrompt = null;
        await prompt.prompt();
        const result = await prompt.userChoice;
        return result.outcome === "accepted";
    }

    async function fullscreen() {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else if (root.requestFullscreen) await root.requestFullscreen();
            else return false;
            return true;
        } catch {
            return false;
        }
    }

    function vibrate(milliseconds = 15) {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        navigator.vibrate?.(Math.min(30, milliseconds));
    }

    window.addEventListener("resize", queueUpdate);
    window.visualViewport?.addEventListener("resize", queueUpdate);
    window.addEventListener("orientationchange", queueUpdate);
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    updateViewport();

    function dispose() {
        if (frame) cancelAnimationFrame(frame);
        window.removeEventListener("resize", queueUpdate);
        window.visualViewport?.removeEventListener("resize", queueUpdate);
        window.removeEventListener("orientationchange", queueUpdate);
        window.removeEventListener("beforeinstallprompt", onInstallPrompt);
        window.removeEventListener("appinstalled", onInstalled);
    }

    return { install, fullscreen, vibrate, canInstall: () => Boolean(installPrompt), dispose };
}
