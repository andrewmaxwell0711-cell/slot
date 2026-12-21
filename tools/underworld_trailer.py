#!/usr/bin/env python3
"""Underworld Empire trailer: 60 s, from the owner's clips, a real gameplay capture and the design logo.

Usage: UW_CLIPS=<folder of the owner's clips> UW_WORK=<work folder> python3 tools/underworld_trailer.py <W> <H> <out-basename>
  720 1280 -> portrait 9:16, 1280 720 -> landscape 16:9; writes <out>.mp4 (H.264/AAC) and <out>.webm (VP9/Opus).
UW_WORK must hold: game.mp4 (tools/capture_gameplay.mjs: real spins against the game server, no staged results),
logo.png (the logo plaque cut from the owner's Underworld design), city-still.png, cinzel-700.ttf (from
assets/fonts/cinzel-700.woff2) and trailer.wav (tools/underworld_audio.py)."""
import subprocess, sys, os
W, H, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
U = os.environ["UW_CLIPS"].rstrip("/") + "/"
D = os.environ.get("UW_WORK", os.getcwd())
FONT = f"{D}/cinzel-700.ttf"
FPS = 30
TMP = f"{D}/seg-{W}x{H}"; os.makedirs(TMP, exist_ok=True)
CITY = U + "13ac3fca-grok_video_2026-12-21-14-53-56.mp4"
BOSS = U + "9b8bbced-grok_video_2026-12-21-15-22-58.mp4"
STAGE = U + "f9dc34f6-grok_video_2026-12-21-15-13-06.mp4"
CLUB = U + "a99530d6-grok_video_2026-12-21-14-54-09.mp4" if os.path.exists(U + "a99530d6-grok_video_2026-12-21-14-54-09.mp4") else None
VAULT = U + "7cfefc53-grok_video_2026-12-21-15-29-26.mp4"
GETAWAY = U + "30721132-grok_video_2026-12-21-14-53-00.mp4" if os.path.exists(U + "30721132-grok_video_2026-12-21-14-53-00.mp4") else None
GAME = f"{D}/game.mp4"

def find(prefix):
    return U + [f for f in os.listdir(U) if f.startswith(prefix) and f.endswith(".mp4")][0]
CLUB = CLUB or find("a99530d6"); GETAWAY = GETAWAY or find("30721132")

small = H if H < W else W  # subtitle sizing follows the short side
def sub(text, t0, t1, who=None):
    """Burned-in subtitle (drawtext). Apostrophes and colons escaped for the filter parser."""
    esc = lambda s: s.replace("\\", "\\\\").replace("'", "\u2019").replace(":", "\\:").replace(",", "\\,")
    fs = int(small * 0.042)
    y = f"h-{int(H*0.17)}"
    parts = [f"drawtext=fontfile={FONT}:text='{esc(text)}':fontsize={fs}:fontcolor=0xF6E7C6:borderw=3:bordercolor=0x000000AA:"
             f"box=1:boxcolor=0x000000A0:boxborderw={int(fs*0.6)}:x=(w-text_w)/2:y={y}:enable='between(t,{t0},{t1})'"]
    if who:
        parts.append(f"drawtext=fontfile={FONT}:text='{esc(who.upper())}':fontsize={int(fs*0.62)}:fontcolor=0xE9C77B:"
                     f"x=(w-text_w)/2:y={y}-{int(fs*1.55)}:enable='between(t,{t0},{t1})'")
    return ",".join(parts)

def fit(extra=""):
    # Cover background (blurred, darkened) + the clip fitted inside it; nothing is cropped from the clip itself.
    return (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=28:2,eq=brightness=-0.18[bg];"
            f"[b]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps={FPS},format=yuv420p" + (("," + extra) if extra else ""))

def seg(name, src, ss, dur, speed=1.0, subs=(), fade_in=0.35, fade_out=0.35):
    """One act piece, video only, exactly `dur` seconds."""
    pts = f"setpts={1/speed:.6f}*(PTS-STARTPTS)," if speed != 1.0 else "setpts=PTS-STARTPTS,"
    f = pts + fit()
    if subs: f += "," + ",".join(sub(*s) for s in subs)
    f += f",fade=t=in:st=0:d={fade_in},fade=t=out:st={dur-fade_out:.3f}:d={fade_out}"
    srcdur = dur * speed
    out = f"{TMP}/{name}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(ss), "-t", f"{srcdur:.3f}", "-i", src, "-filter_complex", f"[0:v]{f}[v]",
                    "-map", "[v]", "-t", f"{dur:.3f}", "-c:v", "libx264", "-crf", "14", "-preset", "medium", out], check=True)
    return out

segs = []
# 00-05 City: the first 2.2 s of the city clip (street only), at 0.44x speed.
segs.append(seg("01-city", CITY, 0, 5.0, speed=0.44, fade_in=0.8))
# 05-15 Boss, his own voice: "Welcome to my city." + "Tonight, you've got three choices. The club, the vault, or the streets. Make your move."
segs.append(seg("02a-boss", BOSS, 0.7, 1.75, subs=[("Welcome to my city.", 0.3, 1.75, "The Boss")], fade_out=0.2))
segs.append(seg("02b-boss", BOSS, 9.75, 8.25, fade_in=0.2, subs=[
    ("Tonight, you've got three choices.", 0.15, 2.3, "The Boss"),
    ("The club, the vault, or the streets.", 2.3, 5.6, "The Boss"),
    ("Make your move.", 6.6, 8.0, "The Boss")]))
# 15-25 Club: the stage performance (own audio), then the singer's line.
segs.append(seg("03a-stage", STAGE, 2.0, 5.0))
segs.append(seg("03b-club", CLUB, 4.3, 5.0, subs=[("Perhaps we can help each other.", 0.4, 4.7, "The singer")]))
# 25-35 The Game: real Underworld Empire spins against the game server (no staged results).
segs.append(seg("04-game", GAME, 0.0, 10.0))
# 35-45 Vault (own audio): the door opens onto the three deposit boxes.
segs.append(seg("05-vault", VAULT, 3.0, 10.0))
# 45-55 Getaway.
segs.append(seg("06-getaway", GETAWAY, 0.0, 10.0))

# 55-60 Title card: the design's logo plaque over the blurred city, then the tagline and studio line.
title = f"{TMP}/07-title.mp4"
lw = int(min(W * 0.84, H * 0.84 * 1380 / 532 * 0.55))
fs1, fs2, fs3 = int(small * 0.05), int(small * 0.06), int(small * 0.024)
tf = (f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:2,eq=brightness=-0.32,setsar=1,fps={FPS},trim=duration=5,setpts=PTS-STARTPTS[bg];"
      f"[1:v]scale={lw}:-1,format=rgba,fade=t=in:st=0.2:d=1.0:alpha=1[logo];"
      f"[bg][logo]overlay=(W-w)/2:H*0.40-h/2:shortest=1,format=yuv420p,"
      f"drawtext=fontfile={FONT}:text='EVERY CHOICE TELLS A STORY':fontsize={fs1}:fontcolor=0xF3E6CF:x=(w-text_w)/2:y=h*0.64:alpha='if(lt(t,1.5),0,min(1,(t-1.5)/0.6))',"
      f"drawtext=fontfile={FONT}:text='CRYSTAL CASINO':fontsize={fs2}:fontcolor=0xE9C77B:x=(w-text_w)/2:y=h*0.74:alpha='if(lt(t,2.4),0,min(1,(t-2.4)/0.6))',"
      f"drawtext=fontfile={FONT}:text='Virtual coins only · no cash value · 18+':fontsize={fs3}:fontcolor=0xD9C9AD:x=(w-text_w)/2:y=h*0.93:alpha='if(lt(t,2.4),0,min(1,(t-2.4)/0.6))',"
      f"fade=t=in:st=0:d=0.4,fade=t=out:st=4.4:d=0.6[v]")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-t", "5", "-i", f"{D}/city-still.png", "-loop", "1", "-t", "5", "-i", f"{D}/logo.png",
                "-filter_complex", tf, "-map", "[v]", "-t", "5", "-c:v", "libx264", "-crf", "14", "-preset", "medium", title], check=True)
segs.append(title)

with open(f"{TMP}/list.txt", "w") as fh:
    fh.write("".join(f"file '{s}'\n" for s in segs))
video = f"{TMP}/video.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", f"{TMP}/list.txt", "-c", "copy", video], check=True)

# Audio: the score (tools/underworld_audio.py trailer.wav) with each clip's own sound placed on the same timeline.
# Score ducks under the Boss's voice and the singing. 48 kHz stereo.
A = f"{D}/trailer.wav"
clips = [  # (src, src_start, dur, timeline_start, gain)
    (BOSS, 0.7, 1.75, 5.0, 1.0), (BOSS, 9.75, 8.25, 6.75, 1.0),
    (STAGE, 2.0, 5.0, 15.0, 0.9), (VAULT, 3.0, 10.0, 35.0, 0.85)]
inputs = ["-i", A]
fc = []
for i, (src, ss, d, at, g) in enumerate(clips, start=1):
    inputs += ["-ss", str(ss), "-t", str(d), "-i", src]
    ms = int(at * 1000)
    fc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-17:TP=-1.5,volume={g},"
              f"afade=t=in:d=0.12,afade=t=out:st={d-0.2:.2f}:d=0.2,adelay={ms}|{ms}[c{i}]")
# score gain: 0.35 under voice/singing (5-20 s), 0.8 elsewhere; 0.55 under the vault's own sound
fc.append("[0:a]aresample=48000,volume='if(between(t,5,20),0.35,if(between(t,35,45),0.55,0.8))':eval=frame[score]")
mixin = "[score]" + "".join(f"[c{i}]" for i in range(1, len(clips) + 1))
fc.append(f"{mixin}amix=inputs={len(clips)+1}:normalize=0:duration=first,alimiter=limit=0.89,atrim=0:60,afade=t=out:st=58.8:d=1.2[a]")
audio = f"{TMP}/audio.wav"
subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(fc), "-map", "[a]", "-ar", "48000", audio], check=True)

# Deliverables: MP4 (H.264 high + AAC, faststart) and WebM (VP9 + Opus).
PAD = ["-vf", "tpad=stop_mode=add:stop_duration=1:color=black", "-t", "60"]  # frame rounding left it a few frames short of 60 s
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", *PAD, "-c:v", "libx264", "-profile:v", "high",
                "-crf", "20", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "160k", f"{OUT}.mp4"], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", *PAD, "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0",
                "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-c:a", "libopus", "-b:a", "128k", f"{OUT}.webm"], check=True)
print("done", OUT)
