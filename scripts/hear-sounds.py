# What does each sound of a film really sound like? CLAP (zero-shot audio labels) on every played segment of the film manifest.
# Run from the repo root: HF_HOME=data/models/hf data/python/bin/python scripts/hear-sounds.py <videoId>   (labels in LABELS; add what you suspect)
import json,subprocess,sys,os,tempfile,torch,soundfile as sf
from transformers import ClapModel, ClapProcessor
LABELS=["vacuum cleaner","hair dryer or fan noise","white noise hiss","wind blowing","person breathing out softly","a sigh","a person's breath","paper page turning","paper rustling","paper tearing","a click","mouse click","a wooden knock","a thud on a table","a bell ding","a shop door bell","a whoosh","a cartoon pop","a magical sparkle chime","pencil scratching on paper","fabric rustle","slippers footsteps on tile floor","a mechanical clicking dial","water bubbling","glass clink","silence","people talking","music"]
proc=ClapProcessor.from_pretrained("laion/clap-htsat-unfused"); model=ClapModel.from_pretrained("laion/clap-htsat-unfused").eval()
m=json.load(open(f'data/cache/code-film/{sys.argv[1]}/manifest.json'))
txt=proc(text=["the sound of "+l for l in LABELS],return_tensors="pt",padding=True)
with torch.no_grad(): te=model.get_text_features(**txt)
te=torch.nn.functional.normalize(te if torch.is_tensor(te) else te.pooler_output,dim=-1)
seen=set(); rows=[]
for s in m['sounds']:
    f=s['file']
    if 'CHÈN' in f: continue
    k=(f,s['inMs'],s['durationMs'])
    if k in seen: continue
    seen.add(k)
    wav=tempfile.mktemp(suffix='.wav')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-ss',str(s['inMs']/1000),'-t',str(s['durationMs']/1000),'-i',os.path.join('data',f),'-ac','1','-ar','48000',wav])
    a,sr=sf.read(wav); os.remove(wav)
    inp=proc(audio=[a],sampling_rate=48000,return_tensors="pt")
    with torch.no_grad(): ae=model.get_audio_features(**inp)
    ae=torch.nn.functional.normalize(ae if torch.is_tensor(ae) else ae.pooler_output,dim=-1)
    p=(100*ae@te.T).softmax(-1)[0]
    top=p.topk(3)
    print(f"{s['scene']:>2} {s['atMs']/1000:5.1f}s {f.split('/')[-1][11:40]:30} -> "+", ".join(f"{LABELS[i]} {v:.2f}" for v,i in zip(top.values.tolist(),top.indices.tolist())),flush=True)
