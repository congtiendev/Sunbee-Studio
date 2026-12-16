# Shared things for scenes 28-60 (picture of all of them: shared_sheet.jpg)

## D1 — app "HỒ SƠ" screen
`import ui` (no ART_FILES entry). `lib.app_screen` / `sc.phone_shot` do ≤ 4 rows; this adds photo, empty and long lists.
- `ui.app(name, rows, highlight=None, scroll=0, avatar='man', empty='Chưa có dòng nào', frame=False, k=1.0)` -> picture 456×1010 (frame=True: phone body, 492×1046). `rows`: `[]`; up to 4 strings or `('Hôm qua','Mới')` (red tag); a number, e.g. 240 = long list of dates, moved by `scroll` rows. `avatar`: `man woman uncle_shades granny anon`, blurred.
- On a shot: `s.stamp(ui.app('Bố', [...], frame=True), x, 500, t, k=0.8, over=True)` (about 390×840; two or three fit side by side, ≥ 420 apart).
- Full screen in two hands: `s = ui.phone_shot(sc, t0, lambda t: ui.app('Bố', 120, scroll=(t-t0)*6, k=ui.S))`; rows below the third are low, so light row 0-2.

## D2 — chapter card
No import: `s.chapter('CÔNG SỞ: XIN NGHỈ\nBẰNG LÝ DO GÌ BÂY GIỜ', t)` (already in lib; scenes 26, 27 use it, so keep it).
`t` defaults to the shot's start + 0.15; it slides in from the left with a whoosh and stays to the shot's end (`until=`). `\n` for two lines.
It covers about x 30-640, y 34-170 on the screen (not zoomed): keep heads, titles and cards out of that corner.

## D4 — company office
`import set_office_art as off`; `ART_FILES = ['set_office_art.py', 'shared18_art.py']`.
WIDE: `s = sc.shot(t, off.office, 'wide')` (floor line y 660; cooler x 130, money tree 260, glass door 1520-1900). `s.layer(off.peach)` = Tết branch at x 1560, before people. Seated: `s.actor(who, x=off.DESK_X[i], **off.DESK)` (x 420, 820, 1220; head y≈455), THEN `s.layer(off.desks)`. `s.layer(off.laptop, dx=x-820)` = lit desk laptop. Standing in front: after desks, `size='wide', floor=950`, x 1600-1800.
DESK CORNER: `s = sc.shot(t, off.corner, 'medium')`; `s.actor(who, x=820, **off.CORNER)` (head y≈320; two: x 620, 1120); THEN `s.layer(off.desk_front)` (top y 722; monitor x 1360-1720 from y 500, keyboard 650-1000, mug 420). Close: same bg `'close'`, `posture='stool'`.

## D5 — notification card (red / soft green)
`import ui` (no ART_FILES entry).
`ui.notify(s, 'Có người vừa xem hồ sơ của bạn.', t, at=(960,430), colour='red', k=1.0, until=999, sfx='ding')`
`colour='green'` = the soft one. Red-white edge card with a yellow bell that swings as it pops in; on the screen (not zoomed), above people. 520 wide at k=1, about 310 tall with two lines, 370 with three; `'\n'` breaks a line where you want, long text wraps itself. `w=`, `size=` (text px, 40).
Still picture for `stamp`/`carry`: `ui.notice(text, colour, k=1.0)`. No time digits on it: add `s.title('6:00', ...)` above if wanted.

## D7 — stock board
`import ui` (no ART_FILES entry).
`ui.board(s, at=(1320,500), t0=None, rows=None, extra=None, extra_at=None, k=1.0, until=999)`
Wooden-framed dark board "BẢNG GIÁ"; the numbers, green/red arrows and little charts change by themselves. It is in the world (moves with the camera); 920 wide, 550 tall (640 with `extra`), so at x 1320 it spans 860-1780: put the person at x ≤ 620, `do('point', to='right')`.
`rows`: `[('PHỞ BÒ', None), ('TRÀ ĐÁ','up'), ('THÁM TỬ','down')]` (None = jumps both ways; default five invented ones). `extra='TÌNH CẢM: ĐỨNG GIÁ'` adds a yellow line at `extra_at`.
Picture only: `ui.stock_board(t, rows, extra)`.

## D9 — comment / message card
`import ui` (no ART_FILES entry).
`pic = ui.post_box(name, text, hearts=0, avatar='man', w=720, lit=False, size=40)`
White card: round portrait, name, the text (wraps itself), a heart with its count (12840 shows as 12.840), "Trả lời". `lit=True` = yellow. `avatar`: `man woman uncle_shades` (bald, sunglasses) `granny anon`.
`s.stamp(pic, x, y, t, sfx='pop', over=True)`: centre (x, y), 740 wide, about 190 + 54 per line tall (two lines ≈ 300). Stack with ≥ 20 px gaps, bottom above y 940. `k=0.8` for three or more.
Round portrait alone: `ui.face_pic(kind, size, blur=0)`.

## D10 — colleagues, peeking over a partition
`import set_office_art as off`; `ART_FILES = ['set_office_art.py', 'shared18_art.py']`.
`off.KHOA` (man, white shirt, green tie), `off.VY` (woman, high ponytail, beige), `off.TUAN` (man, glasses, blue), `off.LAN` (woman, long hair, lilac). Normal actors (any framing, `stool`, lip-sync, actions).
PEEK: in `s = sc.shot(t, off.office, 'wide')`: `a = s.actor(off.VY, x=820, **off.PEEK)` for x 380, 820, 1230, 1640; `off.peek(a, t_up, down=None)`; after all of them `s.layer(off.partitions)` (cubicle wall, top y≈505, to the frame's bottom). Hidden until t_up, then head and shoulders pop up (head centre y≈395). Sounds are yours. `emote` over one: give (x, 250), not the actor.

## D16 — bright clinic room
`import set_clinic_art as cl`; `ART_FILES = ['set_clinic_art.py']`. Background `cl.room` (floor line y 720; flowers x 30-230, window 230-640, calendar 970, green-cross door 1460-1800, two empty chairs 340-510).
People sit with `cl.seated(who)` (same person, on a blue chair): make it once, `me = cl.seated(lib.HOST)`.
WAITING: `s = sc.shot(t, cl.room, 'wide')`; `s.actor(me, x=760, **cl.WAIT)`, x 650-1250, head y≈455.
CONSULTING: `s = sc.shot(t, cl.room, 'medium')`; `s.actor(..., x=640, **cl.AT_DESK)` and x=1280, head y≈320, THEN `s.layer(cl.desk)` (top y 724-820, vase x 960, a clipboard with a form x 690-850; its words are not drawn: use a card). Standing people: `floor=950` in wide.

## D18 — electric pole with flyers
`import props_art as pr`; `ART_FILES = ['props_art.py']`.
`x, y, w, h = pr.pole(s, x=1400, k_=1.0)`: concrete pole, wires to both frame edges, old flyers; call it before the actors. Returns the bare spot left for a new flyer: 164×224 centred (x, 520) at k_=1. Pole ≈ 200 wide, foot at y 985. `k_=1.5` = close look (grows round the spot, foot off frame).
New flyer: `s.stamp(pr.flyer('TÌM CHÓ MÈO\nLẠC', 'GIÁ RẺ'), x, y, t, k=k_, sfx='paper')`; the picture has a cat face; any title/sub. Use `over=False` (default) so it stays on the pole. It also serves `s.carry` in a hand.
Stand people ≥ 350 px to the side. Works over `'alley'` or a flat colour.

## D19 — cardboard boxes of belongings
`import props_art as pr`; `ART_FILES = ['props_art.py']`.
- `s.layer(pr.boxes, dx=0, dy=0)`: a stack of three open boxes with lamp, files, photo, plant; floor at y 985, about x 665-1310, y 500-990 at dx=0 (dx=-600 puts it at the left).
- `s.layer(pr.box_one, dx=, dy=)`: one box, 300×190 centred (960, 540), things up to y 330, bottom y 640.
- Carried: `a = s.actor(who, x=800, size='wide', floor=960)`; `pr.carry_box(s, a, t0=None, t1=999)`: both hands hold a box at the chest; it follows walks and jumps. Do not give that actor arm actions meanwhile; faces and looks are fine. Works in `wide`, `full`, `medium`.

## D21 — the boss in a black swivel chair
`import set_office_art as off`; `ART_FILES = ['set_office_art.py', 'shared18_art.py']`. `off.BOSS`: navy suit, red tie, thin glasses; `posture='stool'` = in the chair, `'stand'` = on his feet.
- Boss room, wide: `import shared10_art as a10`; `s = sc.shot(t, 'office', 'wide')`; `boss = s.actor(off.BOSS, **off.BOSS_AT)` (head ≈ 1340, 405); THEN `s.layer(a10.desk)` (desk x 890-1810, top y 712).
- Medium: `bg off.corner`; `s.actor(off.BOSS, x=900, **off.CORNER)`, then `s.layer(off.desk_front)`.
- Close: `bg off.corner, 'close'`; `s.actor(off.BOSS, x=960, posture='stool')`.
- Chair seen from behind: `s.actor(off.BOSS_BACK, ..., back=True).only(t0, t1)`, then the front one `.only(t1)` = he swivels round.
