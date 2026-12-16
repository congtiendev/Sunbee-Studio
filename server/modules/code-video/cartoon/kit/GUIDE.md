# Writing a scene of "Lịch sử chuyện ấy" with lib.py

A Vietnamese cartoon comedy drawn entirely by code (30 fps; the frame is 1920×1080 unless the work sheet says another, see "Frame shape"). This page is everything you need:
**do not read kit.py, lib.py, lib_art.py, the painter or other scenes**. If something is missing, say so in your report and
do it with the escape hatches below. Work in `d:\Projects\Sunbee-Studio\data\scratch\code-trial`.
Run Python as `$env:PYTHONIOENCODING='utf-8'; ..\..\python\Scripts\python.exe sceneN.py <command>`.
Your files: `sceneN.py` (and `sceneN_art.py` only if you draw something new). Never edit another file.

The user's bar: it is a **film**. Characters move and lip-sync, hands hold things, something changes every 1–2 s.
Never a slideshow of stills.

## Frame shape (read before placing anything)

The work sheet's first line "KHUNG HÌNH CỦA PHIM" gives the frame. The numbers in this page (960, 540, 1920, 1080, x 600–960 ...) are
for the **default 1920×1080 only**. For any other frame (a vertical 1080×1920 Reel, a square 1080×1080) draw natively in that shape:
never crop or letterbox a landscape picture.

- `from frame import FW, FH, CX, CY, PORTRAIT`: frame width, height, centre x, centre y. Use them instead of 1920/1080/960/540 in
  your own art (`ell(CX, ...)`, `FW - 200`, `about=(CX, CY)`). `import lib` also exposes the same names.
- Vertical (FW 1080, FH 1920): the centre column is x 540. One person fills the frame width; two people stand at x ≈ 300 and 780
  or one behind the other, never at 600 and 1280. Backgrounds are drawn tall: the floor in the lower third (y > 1250), the wall and
  window above, props stacked up the height, not spread sideways. Keep the bottom 22% (y > 1500) free of important things: captions sit there.
- Square (1080×1080): like landscape but only x 0–1080.
- Library backgrounds (`'studio'`, `'living'` ...) already adapt: their warp and fill follow the frame, but check the sheet: a
  prop placed at a fixed x may fall outside a narrow frame; if so move it with `dx` or draw your own background in `sceneN_art.py`.
- Captions wrap by themselves to the frame width. Layers you draw in `sceneN_art.py` are in frame px (`FW × FH`).

## Routine

1. Read your batch's job file `jobs/jobA-B.txt`: per scene the narration (the voice says exactly this), the shot list
   (follow its beats), the voice direction, what to reuse, what to draw new, and the shared items' calls.
2. The job file also has each scene's length, every word with its scene time (at the default lead 0.4) and the
   automatic captions (`python lib.py info N` prints them again).
3. Write `sceneN.py`. 2–5 shots; a cut every 2–5 s, on a word.
4. `python sceneN.py sheet` -> `sceneN_sheet.jpg` (several moments of every shot, captions on). **Read the image** and fix.
   `sheet 0.5 3.2 4.0` draws only those moments: use it for re-checks (cheaper to read).
5. `python sceneN.py check` must print `check ok`. Then **stop**. Do not start the full render and never wait for one.

A first sheet takes 1–3 minutes (each new drawing 2–8 s; run it with a 600000 ms timeout). Changing timing, positions,
camera, words or sounds is free; a new pose/face/character draws new pictures.

## The file

```python
"""Scene N: one sentence of what happens."""
import sys
import lib

sc = lib.Scene(N, lead=0.4, tail=0.8)      # tail: seconds held after the voice (longer for a closing gag)

s1 = sc.shot(0.0, bg='studio', framing='medium')        # the first shot starts at 0
me = s1.actor(lib.HOST, x=700, speaks=True)
me.do('wave', 0.2, 1.4)
s1.card('AI CŨNG BIẾT', sc.cue('biết'), at=(1450, 320))

s2 = sc.shot(sc.cue('Bây giờ') - 0.1, bg='living', framing='medium')   # s1 ends here
...
sc.sound(sc.cue('gì') , 'pop')
sc.ambience('living_night')

lib.export(globals(), sc)
if __name__ == '__main__':
    lib.render(sys.modules[__name__])
```

**All times are seconds of the scene** (not of the shot, not of the voice file). Cue beats on words:
`sc.cue('pháo hoa')` = when those narration words start, `sc.cue('gì', nth=2)` = the 2nd time, `end=True` = when they
end. `sc.dur` = scene length. `from math import ...` etc. is free to use.

Captions are automatic (the narration in pieces of ≤ 40 characters). Only if they are badly timed:
`sc.set_captions([(t0, t1, 'text'), ...])`. They are not burnt into the final film, but keep faces, hands that matter and
signs **above the lowest 140 px (y < 940)**.

## Shots

`sc.shot(t0, bg='studio', framing='medium', soft=None, fan=None, focus=(960,480))`

| framing | use | head centre y (standing) | figure height h |
|---|---|---|---|
| `wide`   | the place, several people, feet visible | 372 | 700 |
| `full`   | one or two people head to foot, walking | 261 | 880 |
| `medium` | knees up; the default for talking | 378 | 1360 |
| `close`  | head and shoulders, a punchline (4× slower to draw: few, short); only hands raised to chest or higher are well in frame | 425 | 2100 |

Shoulders are about ±0.11 h wide, a pointing or shrugging arm reaches ±0.3 h: two medium people need ≥ 700 px between
their x, three need `full` or `wide`.

Backgrounds `bg`:

| bg | what | notes |
|---|---|---|
| `'studio'` | the presenter's room, fan turning (medium or close only) | keep him around x 600–960 |
| `'living'` | family living room at night, seen from a seated eye: calendar left (x 300), TV middle (960), window right (1700), mat from y 730, standing fan left | |
| `'living_top'` | the same room from high up (use with `wide`) | |
| `'study'` | a dim study/investigation room | |
| `'cafe'`, `'cafe_close'` | old pavement café (yellowed photo look) | |
| `'office'`, `'office_close'` | office with blinds and plant | the `_close` ones are backdrops for one seated person |
| `'street'`, `'alley'` | pavement with tea stall; narrow alley | |
| `'#f3e3b0'` | a flat colour (for a graphic beat) | |
| `lib.room(...)` | a plain room you furnish (below) | |
| `fn(c)` | your own drawing (below) | |

`soft` blurs the background (default 0 wide/full, 1.2 medium, 4.5 close). In a `close` shot a drawn background is the area
round `focus`, enlarged. A shared room you have not seen: look at your sheet for where its things are.

### A plain room with furniture

`bg = lib.room((fn, x, y, ...), ..., wall='#f3e3b0', wall_dark='#e6cc8a', floor='#d9a866', floor_dark='#b9854a', floor_y=760)`
with `art = __import__('lib_art')`:

| fn and its arguments | |
|---|---|
| `art.window_day, x, y, w=340, h=300, sky='#a9d4f0'` | (x, y) centre |
| `art.door, x, floor, w=230, h=520` | |
| `art.shelf, x, floor, w=300, h=460` | bookcase |
| `art.table, x, top_y, w=520` | top at y = top_y |
| `art.sofa, x, floor, w=720, colour, shade` | |
| `art.bed, x, floor, w=760, cover, cover_sh` | |
| `art.plant, x, floor, k=1.0` | |
| `art.clock_wall, x, y, r=64` | |
| `art.frame_picture, x, y` | a family photo |

Example: `lib.room((art.window_day, 420, 300), (art.sofa, 1350, 820), floor_y=760, wall='#f6d9c4', wall_dark='#e8bfa0')`.
Furniture that stands in front of people (a table) is a layer added **after** the actors: `shot.layer(front_fn)`.

## People

`a = shot.actor(who, x=960, size=None, floor=None, h=None, posture='stand', face='neutral', flip=False, speaks=False,
back=False, soft=0.0, shadow=None)`; things are drawn in the order added. Methods chain; `t1` omitted = end of shot.

- `who`: `lib.HOST` (presenter "Người dẫn": grey hoodie, glasses; `lib.HOST_ROLLED` sleeves up), `lib.BO` (father, blue
  check shirt), `lib.ME` (mother, lilac pyjamas), `lib.CON` (grown child, yellow tee, headphones), or anyone else from
  parameters (never write costume or hair code). Make each once, reuse it:

      boss = lib.person(top='suit', colour='#2c3858', tie='#7d1f2b', hair='thinning', glasses='plain', belly=True)

- `lib.person(sex='man'|'woman', age='adult'|'old'|'child', ...)`
  - `top`: `tee shirt polo tank suit waistcoat cardigan jacket coat` (white doctor) `aodai hoodie dress pyjamas apron`;
    `colour='#hex'`; `inner=` shirt under suit/waistcoat/cardigan/jacket/coat/apron; `sleeve='short'|'long'`
  - `bottom`: `trousers shorts skirt`, `bottom_colour=`; `shoe=`, `seat=`
  - `hair`: `side_part slick bald thinning curly bob shoulder bun long tied ponytail`, `hair_colour=` (old: grey)
  - `glasses='plain'|'round'|'big'|'sun'`; `hat='cap'|'non_la'|'cone'|'beanie'`, `hat_colour=`
  - `tie badge` (lanyard card) `scarf necklace`: True or '#hex'. `watch headphones stethoscope moustache beard eye_bags
    blush belly`: True
  - A child is smaller by itself (don't pass `h`).
- `lib.wear(who, hood=True|'#hex', glasses='big'|'sun'|'round')`: a copy with the hood up / glasses over their own, e.g.
  `shot.actor(lib.wear(lib.HOST, hood=True, glasses='sun'), ...)`; other shots keep `lib.HOST`.
- `size` = a framing name, another size than the shot's (further back: `size='wide'`, `floor=` for the ground);
  `h`/`floor` = exact height / floor line in px.
- `posture`: `'stand'`, `'stool'`, `'floor'` (cross-legged); all work for everyone, as does `back=True` (from behind).
  The family sits on the floor by default in `living`/`living_top`: `shot.family(lib.BO, 'bo')`, `(lib.ME, 'me')`,
  `(lib.CON, 'con')` (bo middle back, me left, con right). Dinner tray over them: `import family_art as fam`, then
  `shot.layer(fam.tray_wide)` in `living_top`, `shot.layer(fam.tray_wide, dy=90)` in `living`.
- `speaks=True`: lip-syncs the voice for the whole shot, for whoever talks **or is quoted** then (the narrator reads
  quotes); nobody else.

**Actions** `a.do(name, t0, t1, side='right', to=None)`; `side` is the **viewer's**; a later action on an arm wins, then
the earlier returns; arms ease by themselves.

- arms: `explain` (talking hands; also `a.say(t0,t1,hands=True)`) `show` (one palm out) `open` (both, "big!") `wave`
  `wag` ("no no") `shh` `offer`/`take` `rest` `hips` `cross` `shrug` `mic`
- `point` + `to=` `left right up_left up_right up down camera` (eyes follow)
- head, feelings: `think temple scratch` (sheepish) `facepalm cover_mouth cover_ears cover_eyes chest` (relieved) `bow`
  (hands together) `nod shake slump shiver`, `lean` + `side`
- whole body: `clap cheer surprise laugh`
- holding: `phone scroll` (reading it) `show_phone` (red app to the viewer) `paper envelope cup gift flower`

**Faces** `a.face(name, t0, t1)`: `neutral smile happy laugh surprised shocked` (pale) `sad angry deadpan suspicious smug
worried sheepish sigh thinking wink whistle closed wince`. Blinks, breathing, head bobbing are automatic.

**Looks and movement**

- `a.look('left'|'right'|'up'|'down'|'camera'|'down_left'|'down_right'|'up_left'|'up_right', t0, t1)`; people talking
  look at each other.
- `a.say(t0, t1, hands=False)`: lip-sync in that span only.
- `a.walk_in(t, dur=1.2, side='left')`, `a.walk_out(t, dur=1.2, side='right')`, `a.walk(t0, t1, from_x, to_x)` (best in
  `full`/`wide`); `a.jump(t, height=60)`; `a.sit(t, 'stool')`, `a.stand_up(t)` (best in `medium`); `a.only(t0, t1)`.
- `flip=True` mirrors. `a.head(t)`, `a.hand('left'|'right', t)` -> (x, y). Standing up raises the head 0.17 h (150 px in
  `full`, 230 in `medium`): no card or title then over the face.

## Things, signs and words (all on a shot)

- `shot.layer(fn, dx=0, dy=0, k=1, deg=0, about=(960,540), t0=None, t1=999, anim=None)`: your drawing `fn(c)` over what
  came before; `anim=lambda t: dict(dx=..., dy=..., k=..., deg=...)` moves it for free.
- `shot.stamp(pic, x, y, t, until=999, deg=0, k=1, sfx=None, over=False)`: a PIL RGBA picture pops in. Ready pictures:
  `lib.item(kind, size=120)` with kind `phone envelope paper gift cup heart lock star bulb check cross money cake`.
- `shot.carry(pic, actor, side='right', t0, t1, dx=0, dy=-0.04)`: the picture follows the actor's hand (give the actor
  `show`/`offer` on that side).
- `shot.hand_over(pic, giver, taker, t)`: giver holds it out, it crosses to the taker's hand at t (both reach by
  themselves; put them facing each other, x about 0.55 h apart).
- `shot.emote(kind, t, at, until=None, size=1, sfx=None)`: `at` = an actor or (x, y). Kinds `? ! ?! !! ... zzz sweat anger
  shock hearts notes sparkle stars tears`. Cheap life: use them on reactions.
- `shot.title(text, t, at=(1500,330), size=100, colour='#ffd23f', edge='#6b3a1c', deg=4, until=999, sfx='pop')`: big
  outlined words (`\n` for lines).
- `shot.card(text, t, at=(1500,330), size=54, deg=-3, until=999, ink, fill, sfx='pop')`: a cream card.
- `shot.bubble(text, t, at, tail=(x,y), size=50, until=999)`: speech bubble centred at `at`, tail to the speaker's mouth
  side (never over a face).
- `shot.chapter('GIA ĐÌNH:\nBỐ MẸ VÀ CON CÁI')`: the small chapter card, top left.
- `shot.bar('Đang cập nhật…', t0, t1, at=(1400,300), to=0.99)`: a loading bar.
- `shot.fan(x, y, k)` a turning standing fan (hub at x, y); `shot.steam(x, y)` over hot food.
- `shot.draw(fn)`: `fn(img, t, s)` draws with cv2 on the working canvas (multiply stage coords by s).

Words are on the screen (not zoomed). Keep them off faces: put them on the side the person is not.

### The app "HỒ SƠ" on a phone in two hands

`sc.phone_shot(t0, 'Bố', rows, highlight=None, lit_at=None, section='Lịch sử', title='HỒ SƠ', rows_at=None, bg='living')`
is a whole shot: rows (≤ 4; `'27 Tết – 22:40'` or `('30 Tết – 23:58', 'Giao thừa')` with a red tag) slide in, row
`highlight` (index) lights at `lit_at` and the camera pushes to it. You can add stamps/sounds to the returned shot.

## Camera

Every shot already pushes in slowly. `shot.camera(zoom=(1.0, 1.12), aim=(x, y), to=(x2, y2))` sets push/pull and pan
(keep zoom ≤ 1.25; a pan needs zoom > 1); `shot.camera((1.0, 1.0))` holds. `shot.punch(t, 0.14, aim=(x,y))` = a quick
push on a punchline. `shot.shake(t, amp=12)` = an impact. Vary it: not the same push in every shot.

## Sounds

`sc.sound(t, name, vol=None)`: `pop pop_big click whoosh ding yes boom hit silence huh stop awkward bonk boing type
shutter tada sad laughs applause bruh dundun paper`, or any file name under `data/system-sounds` (list the folder).
Effects 0.2–0.8, a few, on real actions. `card/title/bubble` pop by themselves (`sfx=None` to stop).
`sc.ambience('studio'|'living_night'|'living_day'|'birds', vol=None)`: one quiet bed (studio if you say nothing).

## Drawing something new (`sceneN_art.py`)

Only what the shared things cannot do. A background or layer is `def name(c):` in frame px (`FW × FH`, 1920×1080 by default).

```python
from kit import k, kd, rect, ell, rng, line, S, P, Cartoon

def cake_table(c):
    rng(c, 2601)                      # call before each object: without it lines "boil" (differ per redraw)
    c.shade(ell(960, 930, 300, 30), '#9a745c', None)                          # a ground shadow first
    c.shape(rect(700, 700, 1220, 780, 20), '#b9793f', shade=('#8f5a29', 14 * S, 6 * S), width=7 * S)
    c.shape(kd([(760, 780), (800, 780), (790, 930), (770, 930)]), '#8f5a29', width=5 * S)
    c.fill(ell(960, 690, 60, 40), '#f6c6d3', slop=0)                          # flat paint, no outline
    line(c, [(960, 650), (960, 600)], 7)                                      # ink stroke
    c.crayon(c.mask(rect(700, 700, 1220, 780, 20)), '#8f5a29', pressure=0.4, angle=30)   # texture
```

Traps:
- `rect(x0,y0,x1,y1,r)` and `ell(cx,cy,rx,ry)` take stage px. A polygon **must** go through `kd([...])` (straight edges) or
  `k([...])` with many points; a few raw points become a loopy blob.
- `shape(...)`'s `width` and `shade` offsets are working px (write `* S`); `line()` takes stage px and width in stage px.
- Paint back to front; nothing floats (give it a shadow or a support). A background fills the whole frame:
  `c.fill(rect(-20,-20,1940,1100,0), '#f3e3b0', slop=0)` first. A layer paints only its object.
- Text is never drawn with strokes: use `title/card/stamp` or PIL with `kit.F_BIG(px)` (Montserrat) or
  `ImageFont.truetype(kit.HAND_FONT, px)`; never the font Coiny.
- Editing this file redraws all of the scene's drawings, so finish the art before tuning the scene.

A new **costume** or **held thing** is rarely needed (register in `sceneN_art.py` into `P.COSTUMES`/`P.HELD` under a name
prefixed `sN_`); prefer `man()/woman()` and `carry()`.

Other escape hatches: `shot.draw`, `shot.stamp`, and kit: `kit.words(text, font, fill, edge, edge_w)`,
`kit.stamp_on(img, pil, x, y, k, deg)` (working px), `kit.pop(t, at)`, `kit.ease(u)`.

## Rules (from the user)

- No states, nations, government, ID papers, politics — neither in words nor in pictures.
- No real brands, logos, other people's characters or a real social network's look; invented ones only.
- Family/love jokes are implied only (a date, fireworks, sheepish faces), nothing intimate.
- Mouths never show teeth or grimace (lib's faces already obey).
- Faces, signs and held things stay above the lowest 140 px.
- On-screen text is Vietnamese with all its marks.
- Real words come from the narration; the picture tells the joke, not a wall of text.

## What makes it good (check on the sheet)

- Every beat of `visualDescription` is visible and reads at a glance; the right person's mouth is moving.
- Someone or something changes every 1–2 s: a new action, a face, an emote, a card, a punch, a walk.
- Reactions are held ~0.6 s after the punchline, then a sound or an emote.
- Hands are where they should be; nobody overlaps another's face; feet on the floor; nothing cut by the frame.
- Keep drawings under 150 a scene (the sheet prints the number): hold poses ≥ 0.8 s; don't stack many short actions on a
  speaking close-up.

Final report (short): shots and times, drawings, what you checked, what is still weak.

## Notes from the first scenes drawn with this guide
- A costume entry is `{'lower', 'upper', 'sleeve'}`, each a function `(fig, who, arms_or_legs)`; `upper` must return the torso mask or the arms fail.
- A hair entry is `{'back', 'front', 'top', 'ears'}`; `fig` helpers: `m_ell(u, v, ru, rv)`, `m_poly`, `paint`, `ink`.
- An actor needs `_p`, one costume per posture. The presenter has no floor costume of his own (see `set_tet_art.HOST_FLOOR`).
- Layer and background functions are cached by function name: never a `lambda`.
- Sound files are named with their extension (`'mi-chuong-gio.mp3'`).
- `scene13.speech` needs `tail='l'` for a tail on the left. `scene10.aged` works only on a finished 1920×1080 frame.
