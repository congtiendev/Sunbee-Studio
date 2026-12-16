# what the narration takes actually say, with word times (local Whisper): python hear.py 21 22 ...
import glob, subprocess, sys
import numpy as np
from pathlib import Path
from faster_whisper import WhisperModel
here = Path(__file__).parent
import os
models = Path(os.environ.get('SUNBEE_MODELS_DIR') or os.path.join(os.environ.get('SUNBEE_DATA') or str(here.parent.parent.parent.parent / 'data'), 'models'))
found = glob.glob(str(models / '**' / 'model.bin'), recursive=True)
model = WhisperModel(str(Path(found[0]).parent) if found else 'small', device='cpu', compute_type='int8',
                     download_root=str(models / 'whisper'))
for i in sys.argv[1:]:
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(here / 'voice' / f'scene{i}.wav'), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
    segs, _ = model.transcribe(np.frombuffer(pcm, np.float32), language='vi', word_timestamps=True, condition_on_previous_text=False)
    words = [w for s in segs for w in s.words]
    print(f'scene{i}:', ' '.join(w.word.strip() for w in words))
    print('   ', ' '.join(f'{w.word.strip()}[{w.start:.2f}-{w.end:.2f}]' for w in words))
