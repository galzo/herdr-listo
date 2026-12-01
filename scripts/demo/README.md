# Demo scripts (not part of Listo)

These scripts exist only to make the README's screenshots and GIF, and to make them again after a
UI change. Install never runs them. Everything they create is made up: the board `demo-shop`
("Bramble & Co. web shop"), a Herdr space called "Demo shop" with two tabs (`checkout` and
`emails`), and the folder `/tmp/demo-shop`. They never touch any other board.

| Script | What it does |
|---|---|
| `seed.sh` | Creates the board `demo-shop`, or empties it and fills it again: 9 tasks, steps half done, one blocked, open questions, decisions, links. If the demo tabs are bound, it sets their current tasks too. Board only: no Herdr needed. |
| `stage.sh` | Runs `seed.sh`, makes the "Demo shop" space with the `checkout` and `emails` tabs (each showing a short made-up agent transcript), binds both tabs to `demo-shop`, and opens the Listo panel. Then take screenshots with `herdr-app shot`. |
| `play.sh` | The GIF scene. Run it in the `checkout` tab while recording: a made-up agent works through task 3 and the board updates live (steps ticked, a question asked and answered, the task done, the next one started). It re-seeds first, so every take starts the same. |
| `clean.sh` | Unbinds the demo tabs, closes the "Demo shop" space, and removes the `demo-shop` board (archive, then delete the archived file). |

```sh
scripts/demo/stage.sh      # set the scene, then screenshots
scripts/demo/play.sh       # in the checkout tab, while recording the GIF
scripts/demo/clean.sh      # remove everything
```

They need `listo` on PATH (`npm run install:local`) and, except `seed.sh`, the Herdr app running.
