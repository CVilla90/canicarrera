# Music and rolling sounds

Every file here is calculated by `tools/music` (Python: `instruments.py`, `compose.py`, `worlds.py`, `rolling.py`).
The tunes were written for this game. No sample, recording or generated track of anybody else is used.

`<world>.start` countdown · `<world>.base|full|fire` layers of a 16-bar loop, a quarter of a second longer at each end · `<world>.win` podium · `rodar.<ground>` marbles rolling.

To change a piece: edit it in `worlds.py`, run `python worlds.py <world>`, and raise the `?v=` in `client/audio/themes.ts`.
