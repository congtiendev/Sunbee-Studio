"""Beats of a song for "Tự dựng mẫu" (numpy only, ffmpeg decodes).

Reads one JSON line on stdin: {"path": "<audio or video file>", "ffmpeg": "<ffmpeg exe>"}.
Writes one JSON line: {"duration", "tempo", "beats": [s…], "downbeat": 0-3, "energy": [0-1 per beat], "start"}.

Method (Ellis 2007, as librosa's beat_track): spectral-flux onset strength → tempo from a comb over the whole song
weighted around 125 BPM (a pick under 90 whose double is nearly as strong is doubled) → beats by dynamic programming
(a beat every period, on strong onsets) → the grid or its half-way points by high-band onset → the bar's first beat
by harmonic change + bass. Checked against CapCut's own beat files of 11 template songs
(`D:/Projects/capcut-mcp/rebuild/learn/beatbench.mjs`): beats within ~20 ms on 9/11, bar starts 9/11.
"""
import json
import subprocess
import sys

import numpy as np

SR = 22050
HOP = 256
N_FFT = 1024
BANDS = 40


def decode(path: str, ffmpeg: str) -> np.ndarray:
    raw = subprocess.run(
        [ffmpeg, "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def spectrogram(y: np.ndarray) -> np.ndarray:
    pad = np.pad(y, (N_FFT // 2, N_FFT // 2))
    frames = 1 + (len(pad) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(frames)[:, None]
    win = np.hanning(N_FFT).astype(np.float32)
    spec = np.abs(np.fft.rfft(pad[idx] * win, axis=1))
    return np.log1p(100.0 * spec)  # (frames, bins), compressed


def banded(spec: np.ndarray, top_hz: float = 11000.0) -> np.ndarray:
    """Bins grouped into log-spaced bands (as the ear hears), so high hiss doesn't outweigh the kick."""
    hz = np.arange(spec.shape[1]) * SR / N_FFT
    edges = np.geomspace(30.0, top_hz, BANDS + 1)
    cols = []
    for a, b in zip(edges[:-1], edges[1:]):
        m = (hz >= a) & (hz < b)
        if m.any():
            cols.append(spec[:, m].mean(axis=1))
    return np.stack(cols, axis=1)


def flux(spec: np.ndarray) -> np.ndarray:
    d = np.maximum(0.0, np.diff(spec, axis=0, prepend=spec[:1]))
    env = d.mean(axis=1)
    # remove the slow trend, keep what stands out
    k = max(1, int(round(0.5 * SR / HOP)))
    trend = np.convolve(env, np.ones(k) / k, mode="same")
    env = np.maximum(0.0, env - trend)
    s = env.std()
    return env / s if s > 0 else env


def comb(env: np.ndarray, bpm: float) -> tuple[float, float]:
    """How strongly the onsets fall on a grid of this tempo (best phase), and that phase in frames."""
    fps = SR / HOP
    period = fps * 60.0 / bpm
    ks = np.arange(0, (len(env) - 2 - period) / period)
    phases = np.arange(0.0, period, 0.5)
    t = phases[:, None] + ks[None, :] * period
    lo = np.floor(t).astype(int)
    frac = t - lo
    hi = np.minimum(lo + 1, len(env) - 1)
    v = (env[lo] * (1 - frac) + env[hi] * frac).mean(axis=1)
    j = int(np.argmax(v))
    return float(v[j]), float(phases[j])


def tempo_of(env: np.ndarray) -> float:
    """The tempo whose beat grid the onsets fit best over the whole song (precise to 0.05 BPM), leaning to 120."""
    best, best_bpm = -1.0, 120.0
    for bpm in np.arange(60.0, 200.0, 0.25):
        v, _ = comb(env, bpm)
        score = v * np.exp(-0.5 * (np.log2(bpm / 125.0) / 0.7) ** 2)
        if score > best:
            best, best_bpm = score, bpm
    # A slow pick whose double carries almost as much is the double (songs edited to are rarely under 90 BPM;
    # a half-tempo grid gave every other beat).
    if best_bpm < 90 and comb(env, best_bpm * 2)[0] >= 0.7 * comb(env, best_bpm)[0]:
        best_bpm *= 2
    fine = max(np.arange(best_bpm - 0.3, best_bpm + 0.3, 0.02), key=lambda b: comb(env, b)[0])
    return float(fine)


def track(env: np.ndarray, bpm: float, tightness: float = 400.0) -> np.ndarray:
    fps = SR / HOP
    period = fps * 60.0 / bpm
    n = len(env)
    # smooth the onsets around one beat so a beat sits on the strongest moment near it
    w = np.exp(-0.5 * (np.arange(-period, period + 1) * 32.0 / period) ** 2)
    local = np.convolve(env, w, mode="same")
    score = local.copy()
    back = -np.ones(n, dtype=int)
    lo, hi = int(round(period / 2)), int(round(2 * period))
    offsets = np.arange(-hi, -lo + 1)
    penalty = -tightness * np.log(-offsets / period) ** 2
    for t in range(n):
        prev = t + offsets
        ok = prev >= 0
        if not ok.any():
            continue
        cand = score[prev[ok]] + penalty[ok]
        j = int(np.argmax(cand))
        if cand[j] > 0:
            score[t] = local[t] + cand[j]
            back[t] = prev[ok][j]
    # end on the best score within the last period
    tail = max(0, n - int(period))
    t = tail + int(np.argmax(score[tail:]))
    beats = []
    while t >= 0:
        beats.append(t)
        t = back[t]
    beats = np.array(beats[::-1])
    # drop weak beats at the very start/end (silence)
    strong = local[beats] > 0.15 * np.median(local[beats])
    if strong.any():
        first, last = np.argmax(strong), len(strong) - 1 - np.argmax(strong[::-1])
        beats = beats[first : last + 1]
    return beats / fps


def main() -> None:
    req = json.loads(sys.stdin.readline())
    y = decode(req["path"], req.get("ffmpeg") or "ffmpeg")
    if len(y) < SR:
        raise SystemExit(json.dumps({"error": "Nhạc quá ngắn (dưới 1 giây)."}))
    spec = banded(spectrogram(y))
    env = flux(spec)
    bpm = tempo_of(env)
    beats = track(env, bpm)
    fps = SR / HOP
    half = 30.0 / bpm
    # The grid may sit half a beat off. Measured on CapCut's own beat grids of 11 remixes: the beat carries more
    # high-band onset (claps, snares, hats above ~2.7 kHz) than the half-way points in 10 of 11, the bass does not
    # (offbeat bass lines). Keep the grid or its half-way points, whichever carries more high-band onset.
    high = flux(spec[:, int(BANDS * 0.62):])

    def high_at(times: np.ndarray) -> float:
        f = np.clip(np.round(times * fps).astype(int), 0, len(high) - 1)
        return float(np.max(np.stack([high[np.clip(f + d, 0, len(high) - 1)] for d in (-1, 0, 1)]), axis=0).mean())

    if len(beats) > 8 and high_at(beats[:-1] + half) > high_at(beats[:-1]):
        beats = beats[:-1] + half
    # The bar's first beat: the phase of 4 where the sound changes most from one beat to the next (chords and
    # sections change on the bar: distance between the mean spectra of consecutive beats) plus where the bass
    # (under ~100 Hz) hits hardest, each relative to its own average — 9 of 11 bar starts of CapCut's grids.
    frames = np.clip(np.round(beats * fps).astype(int), 0, len(spec) - 1)
    if len(frames) > 8:
        means = np.array([spec[a:b].mean(axis=0) if b > a else spec[a] for a, b in zip(frames[:-1], frames[1:])])
        change = np.r_[0.0, np.linalg.norm(np.diff(means, axis=0), axis=1)]
        bass = flux(spec[:, :8])
        bw = np.max(np.stack([bass[np.clip(frames + d, 0, len(bass) - 1)] for d in (-2, -1, 0, 1, 2)]), axis=0)
        nv = np.array([change[p::4].mean() for p in range(4)])
        bv = np.array([bw[p::4].mean() for p in range(4)])
        downbeat = int(np.argmax(nv / max(nv.mean(), 1e-9) + bv / max(bv.mean(), 1e-9)))
    else:
        downbeat = 0
    # loudness between one beat and the next, 0-1
    rms = []
    edges = np.append(beats, len(y) / SR)
    for a, b in zip(edges[:-1], edges[1:]):
        seg = y[int(a * SR) : max(int(a * SR) + 1, int(b * SR))]
        rms.append(float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0)
    rms = np.array(rms)
    top = np.percentile(rms, 95) if len(rms) else 1.0
    energy = np.clip(rms / top, 0, 1) if top > 0 else rms
    loud = np.nonzero(np.abs(y) > 0.02)[0]
    print(
        json.dumps(
            {
                "duration": len(y) / SR,
                "tempo": round(60.0 / float(np.median(np.diff(beats))), 2) if len(beats) > 1 else bpm,
                "beats": [round(float(b), 4) for b in beats],
                "downbeat": downbeat,
                "energy": [round(float(e), 3) for e in energy],
                "start": round(float(loud[0] / SR), 3) if len(loud) else 0.0,
            }
        )
    )


if __name__ == "__main__":
    main()
