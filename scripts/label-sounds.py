# Labels every library sound by what it really sounds like (CLAP, zero-shot) -> data/cache/sound-heard.json
# Input: a JSON list [{id, path, key, startMs, activeMs}] (made by scripts/label-sounds.ts, which runs this).
# Run from the repo root with data/python/bin/python and HF_HOME=data/models/hf.
import json, os, subprocess, sys, tempfile
import soundfile as sf, torch
from transformers import ClapModel, ClapProcessor

items = json.load(open(sys.argv[1]))
out_path = sys.argv[2]
labels = json.load(open("server/modules/edit-plan/heard-labels.json"))
names = [l["label"] for l in labels]
store = json.load(open(out_path)) if os.path.exists(out_path) else {}
todo = [i for i in items if store.get(i["id"], {}).get("key") != i["key"]]
print(f"{len(todo)} of {len(items)} sounds to label", flush=True)
if not todo:
    sys.exit(0)
proc = ClapProcessor.from_pretrained("laion/clap-htsat-unfused")
model = ClapModel.from_pretrained("laion/clap-htsat-unfused").eval()
norm = lambda x: torch.nn.functional.normalize(x if torch.is_tensor(x) else x.pooler_output, dim=-1)
with torch.no_grad():
    te = norm(model.get_text_features(**proc(text=["the sound of " + n for n in names], return_tensors="pt", padding=True)))
for n, it in enumerate(todo):
    wav = tempfile.mktemp(suffix=".wav")
    start = it["startMs"] / 1000
    length = min(max(it["activeMs"] + 250, 300), 8000) / 1000
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(start), "-t", str(length), "-i", it["path"], "-ac", "1", "-ar", "48000", wav])
    try:
        a, _ = sf.read(wav)
        with torch.no_grad():
            ae = norm(model.get_audio_features(**proc(audio=[a], sampling_rate=48000, return_tensors="pt")))
        p = (100 * ae @ te.T).softmax(-1)[0]
        top = p.topk(3)
        store[it["id"]] = {"key": it["key"], "heard": [{"label": names[i], "score": round(v, 3)} for v, i in zip(top.values.tolist(), top.indices.tolist())]}
    except Exception as e:  # unreadable / empty: leave unlabelled
        print("skip", it["id"], e, flush=True)
    finally:
        if os.path.exists(wav): os.remove(wav)
    if n % 50 == 49:
        json.dump(store, open(out_path, "w"), ensure_ascii=False)
        print(f"{n + 1}/{len(todo)}", flush=True)
json.dump(store, open(out_path, "w"), ensure_ascii=False)
print("done", flush=True)
