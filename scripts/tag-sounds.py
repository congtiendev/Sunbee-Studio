"""
Listen to the system sound library and write what is heard in each recording into its catalog entry (`heard`), so the
ambience picker goes by what a recording contains, not by its name (audio-mix §10: "không tin tên file").

Model: PANNs Cnn14 (AudioSet, 527 classes, Kong et al. 2020, MIT licence), weights in data/models/panns/. The log-mel
front end is written here with torch so nothing beyond torch and numpy is needed.

Usage (Sunbee's own Python):
  data/python/Scripts/python.exe scripts/tag-sounds.py [--categories amb-pho,amb-nha] [--write] [--report out.json]
Without --write it only prints what it hears.
"""

import argparse
import csv
import json
import math
import os
import subprocess
import sys

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get("SUNBEE_DATA_DIR") or os.path.join(ROOT, "data")
MODEL_DIR = os.path.join(ROOT, "data", "models", "panns")
SR = 32000

# AudioSet classes → the word the picker knows. A window counts when the class's score passes its threshold;
# distant birds score low against traffic, so their threshold is lower.
WORDS = {
    "chim": (["Bird", "Bird vocalization, bird call, bird song", "Chirp, tweet", "Crow", "Pigeon, dove", "Owl", "Caw", "Coo"], 0.08),
    "gà": (["Chicken, rooster", "Crowing, cock-a-doodle-doo", "Fowl"], 0.15),
    "quạt": (["Mechanical fan", "Air conditioning"], 0.15),
    "chó": (["Dog", "Bark", "Bow-wow", "Yip", "Howl"], 0.2),
    "nhạc": (["Music"], 0.35),
    "người nói": (["Speech", "Conversation", "Chatter", "Hubbub, speech noise, speech babble"], 0.3),
    "trẻ em": (["Children playing", "Child speech, kid speaking", "Baby cry, infant cry"], 0.2),
    "còi xe": (["Vehicle horn, car horn, honking", "Toot", "Air horn, truck horn"], 0.2),
    "xe máy": (["Motorcycle"], 0.2),
    "xe cộ": (["Traffic noise, roadway noise", "Car", "Vehicle", "Car passing by", "Bus", "Truck"], 0.25),
    "bước chân": (["Walk, footsteps"], 0.2),
    "côn trùng": (["Insect", "Cricket"], 0.15),
    "ếch": (["Frog", "Croak"], 0.15),
    "mưa": (["Rain", "Raindrop", "Rain on surface"], 0.2),
    "nước": (["Water", "Stream", "Waterfall", "Ocean", "Waves, surf"], 0.25),
    "gió": (["Wind", "Rustling leaves"], 0.25),
    "bát đĩa": (["Dishes, pots, and pans", "Cutlery, silverware"], 0.15),
    "chiên xào": (["Frying (food)", "Sizzle"], 0.15),
}
# Heard in at least this share of the windows, or in this many windows (a single chirp is not "birds"), to be in it.
MIN_SHARE = 0.04
MIN_WINDOWS = 3


def mel_filters(sr: int, n_fft: int, n_mels: int, fmin: float, fmax: float) -> np.ndarray:
    """Slaney-style mel filter bank with Slaney area normalisation (what librosa.filters.mel gives by default)."""

    def hz_to_mel(f):
        f = np.asanyarray(f, dtype=np.float64)
        f_sp = 200.0 / 3
        mels = f / f_sp
        min_log_hz = 1000.0
        min_log_mel = min_log_hz / f_sp
        logstep = math.log(6.4) / 27.0
        return np.where(f >= min_log_hz, min_log_mel + np.log(np.maximum(f, 1e-10) / min_log_hz) / logstep, mels)

    def mel_to_hz(m):
        m = np.asanyarray(m, dtype=np.float64)
        f_sp = 200.0 / 3
        freqs = f_sp * m
        min_log_hz = 1000.0
        min_log_mel = min_log_hz / f_sp
        logstep = math.log(6.4) / 27.0
        return np.where(m >= min_log_mel, min_log_hz * np.exp(logstep * (m - min_log_mel)), freqs)

    fftfreqs = np.linspace(0, sr / 2, 1 + n_fft // 2)
    mel_f = mel_to_hz(np.linspace(hz_to_mel(fmin), hz_to_mel(fmax), n_mels + 2))
    fdiff = np.diff(mel_f)
    ramps = np.subtract.outer(mel_f, fftfreqs)
    weights = np.zeros((n_mels, len(fftfreqs)))
    for i in range(n_mels):
        lower = -ramps[i] / fdiff[i]
        upper = ramps[i + 2] / fdiff[i + 1]
        weights[i] = np.maximum(0, np.minimum(lower, upper))
    enorm = 2.0 / (mel_f[2 : n_mels + 2] - mel_f[:n_mels])
    weights *= enorm[:, None]
    return weights.astype(np.float32)


class ConvBlock(nn.Module):
    def __init__(self, cin, cout):
        super().__init__()
        self.conv1 = nn.Conv2d(cin, cout, 3, 1, 1, bias=False)
        self.conv2 = nn.Conv2d(cout, cout, 3, 1, 1, bias=False)
        self.bn1 = nn.BatchNorm2d(cout)
        self.bn2 = nn.BatchNorm2d(cout)

    def forward(self, x):
        x = F.relu_(self.bn1(self.conv1(x)))
        x = F.relu_(self.bn2(self.conv2(x)))
        return F.avg_pool2d(x, 2)


class Cnn14(nn.Module):
    def __init__(self):
        super().__init__()
        self.bn0 = nn.BatchNorm2d(64)
        chans = [1, 64, 128, 256, 512, 1024, 2048]
        for i in range(6):
            setattr(self, f"conv_block{i + 1}", ConvBlock(chans[i], chans[i + 1]))
        self.fc1 = nn.Linear(2048, 2048)
        self.fc_audioset = nn.Linear(2048, 527)
        self.register_buffer("melW", torch.from_numpy(mel_filters(SR, 1024, 64, 50, 14000).T.copy()))
        self.register_buffer("window", torch.hann_window(1024, periodic=True))

    def logmel(self, wave):
        spec = torch.stft(wave, 1024, 320, 1024, self.window, center=True, pad_mode="reflect", return_complex=True)
        power = spec.abs() ** 2  # (batch, freq, time)
        mel = torch.matmul(power.transpose(1, 2), self.melW)  # (batch, time, mel)
        return 10.0 * torch.log10(torch.clamp(mel, min=1e-10))

    def forward(self, wave):
        x = self.logmel(wave)[:, None]  # (batch, 1, time, mel)
        x = self.bn0(x.transpose(1, 3)).transpose(1, 3)
        for i in range(6):
            x = getattr(self, f"conv_block{i + 1}")(x)
        x = torch.mean(x, dim=3)
        x = torch.max(x, dim=2)[0] + torch.mean(x, dim=2)
        x = F.relu_(self.fc1(x))
        return torch.sigmoid(self.fc_audioset(x))


def load_model():
    weights = [f for f in os.listdir(MODEL_DIR) if f.startswith("Cnn14") and f.endswith(".pth")]
    if not weights:
        sys.exit(f"No Cnn14 weights in {MODEL_DIR}")
    state = torch.load(os.path.join(MODEL_DIR, weights[0]), map_location="cpu", weights_only=False)
    state = state.get("model", state)
    model = Cnn14()
    own = {k: v for k, v in state.items() if not k.startswith(("spectrogram_extractor", "logmel_extractor"))}
    missing, unexpected = model.load_state_dict(own, strict=False)
    missing = [k for k in missing if k not in ("melW", "window")]
    if missing or unexpected:
        sys.exit(f"Weights do not fit: missing {missing}, unexpected {unexpected}")
    return model.eval()


def labels():
    with open(os.path.join(MODEL_DIR, "class_labels_indices.csv"), encoding="utf8") as f:
        return [row["display_name"] for row in csv.DictReader(f)]


def decode(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def listen(model, names, wave: np.ndarray, win_s=2.0, hop_s=1.0):
    """Scores per window: (windows, 527)."""
    win, hop = int(win_s * SR), int(hop_s * SR)
    if len(wave) < win:
        wave = np.pad(wave, (0, win - len(wave)))
    starts = list(range(0, len(wave) - win + 1, hop))
    out = []
    with torch.no_grad():
        for i in range(0, len(starts), 16):
            batch = torch.from_numpy(np.stack([wave[s : s + win] for s in starts[i : i + 16]]))
            out.append(model(batch).numpy())
    return np.concatenate(out), [s / SR for s in starts]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--categories", default="", help="comma list; default every amb-* and nature category")
    ap.add_argument("--files", default="", help="comma list of audio files to only print (no catalog)")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--report", default="")
    args = ap.parse_args()
    model, names = load_model(), labels()
    index = {n: i for i, n in enumerate(names)}
    for word, (classes, _) in WORDS.items():
        for c in classes:
            if c not in index:
                sys.exit(f"Unknown AudioSet class {c!r} for {word}")

    def hear(path):
        scores, times = listen(model, names, decode(path))
        found = {}
        for word, (classes, threshold) in WORDS.items():
            col = scores[:, [index[c] for c in classes]].max(axis=1)
            hits = [round(t, 1) for t, v in zip(times, col) if v >= threshold]
            share = len(hits) / len(times)
            if len(hits) >= MIN_WINDOWS or share >= MIN_SHARE:
                found[word] = {"share": round(share, 3), "max": round(float(col.max()), 3), "at": hits[:12]}
        return found

    if args.files:
        for f in args.files.split(","):
            print(os.path.basename(f), json.dumps(hear(f), ensure_ascii=False))
        return

    catalog_path = os.path.join(DATA, "system-sounds", "catalog.json")
    with open(catalog_path, encoding="utf8") as f:
        catalog = json.load(f)
    wanted = set(filter(None, args.categories.split(",")))
    report = {}
    for sound in catalog["sounds"]:
        cat = sound["category"]
        if wanted and cat not in wanted or not wanted and not (cat.startswith("amb-") or cat == "nature"):
            continue
        found = hear(os.path.join(DATA, "system-sounds", sound["file"]))
        report[sound["id"]] = found
        print(sound["id"], "→", ", ".join(f"{w} {v['share']:.0%} (max {v['max']})" for w, v in found.items()) or "—", flush=True)
        # A recording a person checked by ear ("nghe-tay": the tagger hears cicadas as frogs) keeps its list.
        if args.write and "nghe-tay" not in sound.get("tags", []):
            sound["heard"] = list(found.keys())
    if args.report:
        with open(args.report, "w", encoding="utf8") as f:
            json.dump(report, f, ensure_ascii=False, indent=1)
    if args.write:
        tmp = catalog_path + ".tmp"
        with open(tmp, "w", encoding="utf8") as f:
            json.dump(catalog, f, ensure_ascii=False, indent=2)
        os.replace(tmp, catalog_path)
        print("catalog written")


if __name__ == "__main__":
    main()
