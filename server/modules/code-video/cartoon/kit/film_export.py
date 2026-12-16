"""The scenes' film data for "Dựng", as JSON on stdout:  python film_export.py 1 2 3 ...
Per scene: its length, where the voice starts, the subtitle lines (ms from the voice's start), the shots (ms from the
scene's start) and the sounds each shot asks for (`at` seconds from the shot's start, `what` in words from the sound's
catalog entry). UI chatter (pop, click) is left out: the sound step puts sounds only where the picture needs one."""
import sys, os, json
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE); sys.path.insert(0, HERE)
import kit

try:
    HINTS = json.load(open(os.path.join(HERE, 'sfx_hints.json'), encoding='utf-8'))
except OSError:
    HINTS = {}
CHATTER = {'pop.mp3', 'mouse-click-sound-effect.mp3'}


def catalog():
    path = os.path.join(kit.F.DATA, 'system-sounds', 'catalog.json')
    try:
        return {os.path.basename(s['file']): s for s in json.load(open(path, encoding='utf-8'))['sounds']}
    except OSError:
        return {}


def main(indexes):
    cat = catalog()
    out = []
    for i in indexes:
        m = kit._scene(f'scene{i}')
        T = kit._timing(f'scene{i}')
        sc = m.SCENE
        starts = [s.t0 for s in sc.shots]
        shots = []
        for n, t0 in enumerate(starts):
            t1 = starts[n + 1] if n + 1 < len(starts) else T.dur
            shots.append(dict(order=n + 1, startMs=round(t0 * 1000), durationMs=round((t1 - t0) * 1000), sounds=[]))
        for t, name, *_ in m.SFX(T):
            if name in CHATTER:
                continue
            shot = max((s for s in shots if s['startMs'] <= t * 1000 + 1), key=lambda s: s['startMs'])
            entry = cat.get(name, {})
            what = entry.get('use') or entry.get('name') or name
            shot['sounds'].append(dict(at=round(t - shot['startMs'] / 1000, 3), what=what))
        for h in HINTS.get(str(i), []):
            try:
                t = sc.cue(h['phrase'], h.get('nth', 1)) + h.get('offset', 0.0)
            except ValueError:
                continue
            shot = max((s for s in shots if s['startMs'] <= t * 1000 + 1), key=lambda s: s['startMs'])
            shot['sounds'].append(dict(at=round(t - shot['startMs'] / 1000, 3), what=h['what']))
        caps = [dict(fromMs=round((a - T.lead) * 1000), toMs=round((b - T.lead) * 1000), text=text) for a, b, text in m.captions(T)]
        out.append(dict(index=i, durationMs=round(T.dur * 1000), leadMs=round(T.lead * 1000), voiceMs=round(T.voice * 1000), lines=caps, shots=shots))
    print(json.dumps(out, ensure_ascii=False))


if __name__ == '__main__':
    main([int(a) for a in sys.argv[1:]])
