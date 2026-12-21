"""Original synthesized soundtrack and sound effects for Underworld Empire's cinematics.

Everything here is generated from code (no samples): a dark orchestral bed (low strings, brass swells,
timpani) with vintage jazz elements (walking upright bass, brushed snare, ride cymbal, muted horn), and
environmental effects (rain, thunder, a V8 engine, tyre hiss, vault mechanism, club room tone, clock).

Usage: python tools/underworld_audio.py <out_dir>
Writes 48 kHz stereo WAVs: boss.wav, club.wav, vault.wav, getaway.wav, city.wav (15 s each) and trailer.wav (60 s).
"""
import sys, wave
import numpy as np
from scipy import signal

SR = 48000
rng = np.random.default_rng(1932)


def t_axis(d): return np.arange(int(d * SR)) / SR
def lp(x, f, order=2): return signal.sosfilt(signal.butter(order, f, "low", fs=SR, output="sos"), x)
def hp(x, f, order=2): return signal.sosfilt(signal.butter(order, f, "high", fs=SR, output="sos"), x)
def bp(x, lo, hi, order=2): return signal.sosfilt(signal.butter(order, [lo, hi], "band", fs=SR, output="sos"), x)
def env_ad(n, a, d):
    a = max(1, int(a * SR)); e = np.exp(-np.arange(n) / max(1, d * SR)); e[:a] *= np.linspace(0, 1, a); return e
def place(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= buf.shape[-1]: return
    n = min(x.shape[-1], buf.shape[-1] - i)
    buf[..., i:i + n] += gain * x[..., :n]
def stereo(x, pan=0.0):  # pan -1..1, equal power
    a = (pan + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)])
def fade(x, fi=0.02, fo=0.3):
    n = x.shape[-1]; i, o = int(fi * SR), int(fo * SR)
    x[..., :i] *= np.linspace(0, 1, i); x[..., n - o:] *= np.linspace(1, 0, o); return x
def saw(f, t, detune=0.0):
    ph = np.cumsum(np.full_like(t, f) * (1 + detune) / SR) if np.isscalar(f) else np.cumsum(f * (1 + detune) / SR)
    return 2 * (ph % 1) - 1
def midi(n): return 440.0 * 2 ** ((n - 69) / 12)

# ---------------------------------------------------------------- environment
def rain(d, amount=1.0):
    n = int(d * SR)
    wash = np.stack([bp(rng.standard_normal(n), 400, 9000), bp(rng.standard_normal(n), 400, 9000)]) * 0.05
    drops = np.zeros((2, n))
    for _ in range(int(d * 180 * amount)):
        k = int(rng.integers(0, n - 2000)); f = rng.uniform(2500, 7000)
        tt = np.arange(1200) / SR
        drops[int(rng.integers(0, 2)), k:k + 1200] += np.sin(2 * np.pi * f * tt) * np.exp(-tt * 900) * rng.uniform(0.02, 0.08)
    return (wash + drops) * amount

def thunder(d=6.0):
    n = int(d * SR)
    x = lp(rng.standard_normal(n), 180, 4) * env_ad(n, 0.25, 1.6) * 1.8
    crack = hp(rng.standard_normal(n), 900) * env_ad(n, 0.005, 0.12) * 0.25
    return stereo(x + crack, rng.uniform(-0.4, 0.4))

def engine(d, rpm):
    """V8 rumble: firing frequency = rpm/60*4, with harmonics, combustion noise and soft saturation."""
    t = t_axis(d)
    rpm = np.interp(t, np.linspace(0, d, len(rpm)), rpm)
    f = rpm / 60 * 4
    ph = np.cumsum(f / SR)
    x = sum(np.sin(2 * np.pi * ph * k + k) / k ** 0.9 for k in (0.5, 1, 1.5, 2, 3, 4))
    x += lp(rng.standard_normal(len(t)), 600) * 0.6 * (rpm / rpm.max())
    x = np.tanh(1.6 * lp(x, 900)) * 0.22
    return stereo(x, 0.0)

def tyre_hiss(d, level=0.08):
    n = int(d * SR)
    return np.stack([bp(rng.standard_normal(n), 1500, 7000), bp(rng.standard_normal(n), 1500, 7000)]) * level

def clank(f0=180, decay=0.6):
    t = t_axis(decay * 3)
    partials = [1, 2.76, 5.4, 8.93, 13.3]
    x = sum(np.sin(2 * np.pi * f0 * p * t + p) * np.exp(-t * (2.2 + p) / decay) / (1 + p * 0.6) for p in partials)
    x += hp(rng.standard_normal(len(t)), 2000) * np.exp(-t * 60) * 0.5
    return x * 0.35

def ratchet(d=1.2, rate=14):
    out = np.zeros(int(d * SR))
    for i in range(int(d * rate)):
        c = clank(rng.uniform(900, 1400), 0.03)
        k = int(i / rate * SR); n = min(len(c), len(out) - k)
        out[k:k + n] += c[:n] * 0.4
    return out

def door_groan(d=3.0):
    t = t_axis(d)
    f = 55 + 18 * np.sin(2 * np.pi * 0.7 * t) + 6 * rng.standard_normal(len(t)).cumsum() / SR
    x = np.tanh(2 * saw(f, t)) * 0.12
    return lp(x, 700) * env_ad(len(t), 0.4, d * 0.6)

def room_tone(d, level=0.03):
    n = int(d * SR)
    murmur = bp(rng.standard_normal(n), 180, 900, 3)
    mod = lp(np.abs(rng.standard_normal(n)), 3) * 6
    return stereo(murmur * mod * level)

def glass_clink():
    t = t_axis(0.8)
    return sum(np.sin(2 * np.pi * f * t) * np.exp(-t * 7) for f in (2900, 4150, 6100)) * 0.05

def clock(d):
    out = np.zeros(int(d * SR))
    for k in np.arange(0.2, d, 1.0):
        c = clank(2400, 0.02) * 0.3; i = int(k * SR); out[i:i + len(c)] += c[: len(out) - i]
    return stereo(out, -0.5)

# ---------------------------------------------------------------- music
PROG = [(50, "m"), (46, "M"), (43, "m"), (45, "7")]  # D minor, Bb, G minor, A7 (roots as MIDI)
def chord_notes(root, kind):
    third = 3 if kind == "m" else 4
    tones = [0, third, 7] + ([10] if kind == "7" else [])
    return [root + 12 + x for x in tones]

def strings(d, bar=2.4, level=0.06):
    t = t_axis(d); out = np.zeros((2, len(t)))
    for i, b0 in enumerate(np.arange(0, d, bar)):
        root, kind = PROG[i % 4]
        seg = t_axis(min(bar * 1.15, d - b0))
        if not len(seg): continue
        voice = sum(saw(midi(n), seg, dt) for n in chord_notes(root, kind) for dt in (-0.004, 0.003))
        voice = lp(voice, 1400) * np.sin(np.pi * np.clip(seg / (bar * 1.15), 0, 1)) ** 1.2
        place(out, stereo(voice, (i % 2) * 0.4 - 0.2), b0, level)
    return out

def walking_bass(d, bpm=92, level=0.32):
    beat = 60 / bpm; out = np.zeros((2, int(d * SR)))
    k = 0
    for b in np.arange(0, d, beat):
        bar = int(b / (beat * 4))
        root, kind = PROG[bar % 4]
        step = [0, 3 if kind == "m" else 4, 7, 5][k % 4]
        f = midi(root - 12 + step)
        seg = t_axis(beat * 0.95)
        x = (np.sin(2 * np.pi * f * seg) + 0.35 * np.sin(4 * np.pi * f * seg)) * env_ad(len(seg), 0.008, 0.35)
        x += lp(rng.standard_normal(len(seg)), 1200) * env_ad(len(seg), 0.001, 0.02) * 0.3  # finger pluck
        place(out, stereo(x, -0.15), b, level)
        k += 1
    return out

def brushes(d, bpm=92, level=0.05):
    beat = 60 / bpm; out = np.zeros((2, int(d * SR)))
    for b in np.arange(0, d, beat / 3):
        i = int(round(b / (beat / 3)))
        if i % 3 == 1: continue  # swing: 1 . 3 triplet
        seg = t_axis(0.25)
        swish = bp(rng.standard_normal(len(seg)), 2500, 9000) * env_ad(len(seg), 0.02, 0.08)
        acc = 1.0 if i % 6 == 3 else 0.55
        place(out, stereo(swish, 0.3), b, level * acc)
        if i % 3 == 0:  # ride
            ride = hp(rng.standard_normal(len(seg)), 6000) * env_ad(len(seg), 0.001, 0.18)
            place(out, stereo(ride, 0.5), b, level * 0.5)
    return out

def muted_horn(phrase, start_bpm=92, level=0.09):
    """phrase: list of (beat_offset, midi, beats)."""
    beat = 60 / start_bpm
    end = max(o + l for o, _, l in phrase) * beat + 1
    out = np.zeros((2, int(end * SR)))
    for o, n, l in phrase:
        seg = t_axis(l * beat)
        vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * seg) * np.clip(seg / 0.3, 0, 1)
        x = saw(midi(n) * vib, seg)
        x = bp(x, 700, 2600, 2) * env_ad(len(seg), 0.06, l * beat * 0.9)
        place(out, stereo(x, 0.25), o * beat, level)
    return out

def timpani(at_list, d, level=0.5):
    out = np.zeros((2, int(d * SR)))
    for at in at_list:
        seg = t_axis(2.0)
        f = 73 * (1 + 0.04 * np.exp(-seg * 8))
        x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(len(seg), 0.003, 0.7)
        x += lp(rng.standard_normal(len(seg)), 400) * env_ad(len(seg), 0.001, 0.05)
        place(out, stereo(x), at, level)
    return out

def brass_swell(d, root=38, level=0.12):
    t = t_axis(d)
    x = sum(saw(midi(n), t, dt) for n in (root, root + 7, root + 12) for dt in (-0.003, 0.004))
    cutoff_env = np.clip(t / d, 0, 1) ** 2
    x = lp(x, 500) * (0.2 + cutoff_env) + lp(x, 2200) * cutoff_env * 0.6
    return stereo(x * np.sin(np.pi * np.clip(t / d, 0, 1)) * level)

HORN = [(0, 62, 1.5), (1.5, 65, 0.5), (2, 69, 2), (4, 67, 1), (5, 65, 1), (6, 64, 2), (8, 62, 3)]

# ---------------------------------------------------------------- scenes
def mix(*layers, d, target_rms=0.13):
    out = np.zeros((2, int(d * SR)))
    for L in layers: place(out, L, 0, 1.0)
    peak = np.max(np.abs(out)) or 1
    out = np.tanh(out / peak * 1.2) * 0.85 / np.tanh(1.2)
    rms = float(np.sqrt(np.mean(out ** 2)))
    if rms > target_rms: out *= target_rms / rms  # sit under the game's own sounds
    return fade(out, 0.05, 0.6)

def scene_boss(d=15):
    return mix(rain(d, 0.55), clock(d), strings(d, level=0.05), walking_bass(d, level=0.18),
               lp(thunder(5)[0], 300)[None, :].repeat(2, 0) * 0.5, d=d)

def scene_club(d=15):
    out = np.zeros((2, int(d * SR)))
    place(out, room_tone(d, 0.05), 0)
    for at in (2.1, 6.4, 9.8, 12.5): place(out, stereo(glass_clink(), rng.uniform(-.6, .6)), at)
    return mix(out, walking_bass(d, level=0.3), brushes(d), muted_horn(HORN), muted_horn(HORN), strings(d, level=0.025), d=d)

def scene_vault(d=15):
    out = np.zeros((2, int(d * SR)))
    for at, f in ((0.6, 140), (2.2, 160), (3.8, 120)): place(out, stereo(clank(f, 0.9)), at, 1.0)
    place(out, stereo(ratchet(2.4), -0.2), 4.5)
    place(out, stereo(door_groan(4.5)), 7.0)
    place(out, timpani([1.0, 3.0, 7.0, 11.5], d), 0)
    return mix(out, strings(d, bar=3.0, level=0.05), brass_swell(d, 38, 0.08), d=d)

def scene_getaway(d=15):
    rpm = [900, 1400, 3800, 4200, 2600, 4600, 5200, 3000, 1600]
    out = engine(d, rpm)
    hiss = tyre_hiss(d) * np.clip(np.interp(t_axis(d), [0, 2, 3, 15], [0, 0.2, 1, 1]), 0, 1)
    return mix(out, hiss, rain(d, 1.0), walking_bass(d, bpm=120, level=0.22), brushes(d, bpm=120, level=0.04),
               timpani([0.5, 2.5, 8.0], d, 0.4), d=d)

def scene_city(d=15):
    out = rain(d, 1.2)
    place(out, thunder(6), 3.5, 0.9)
    return mix(out, strings(d, level=0.05), brass_swell(d, 38, 0.06), d=d)

def trailer(d=60):
    out = np.zeros((2, int(d * SR)))
    # music bed for the whole minute, then per-act effects
    place(out, strings(d, level=0.05), 0)
    place(out, walking_bass(55, level=0.2), 5)
    place(out, brushes(40, level=0.035), 15)
    place(out, muted_horn(HORN), 16)
    place(out, muted_horn(HORN, level=0.07), 26)
    place(out, timpani([0.2, 4.8, 14.8, 24.8, 34.8, 44.8, 54.6, 55.4], d, 0.55), 0)
    place(out, brass_swell(10, 38, 0.13), 50)
    # 00-05 city
    place(out, rain(6, 1.2), 0); place(out, thunder(6), 1.5, 0.9)
    # 05-15 boss
    place(out, rain(10, 0.4), 5); place(out, clock(10), 5, 0.8)
    # 15-25 club
    place(out, room_tone(10, 0.05), 15)
    for at in (17.0, 20.5, 23.0): place(out, stereo(glass_clink(), 0.4), at)
    # 25-35 game: reel motors are added from the real game audio? keep a soft mechanical bed
    for at in np.arange(26, 34, 2.0): place(out, stereo(ratchet(0.9, 22), 0.1), at, 0.6)
    # 35-45 vault
    for at, f in ((35.4, 140), (36.8, 120)): place(out, stereo(clank(f, 0.9)), at)
    place(out, stereo(door_groan(4.0)), 38.5)
    # 45-55 getaway
    place(out, engine(10, [1200, 4200, 5200, 3600, 5600, 4000]), 45)
    place(out, tyre_hiss(10), 45); place(out, rain(10, 1.0), 45)
    return mix(out, d=d, target_rms=0.17)

def write(path, x):
    x = np.clip(x, -1, 1)
    data = (x.T * 32767).astype("<i2").tobytes()
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data)

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    for name, fn in (("boss", scene_boss), ("club", scene_club), ("vault", scene_vault), ("getaway", scene_getaway),
                     ("city", scene_city), ("trailer", trailer)):
        write(f"{out}/{name}.wav", fn())
        print("wrote", name)
