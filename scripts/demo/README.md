# Demo scripts (not part of Listo)

These scripts exist only to make the README's screenshots and GIF, and to make them again after a
UI change. Install never runs them. Everything they create is made up: the board `demo-api`
("Orders API: auth & reliability", a Node/Postgres backend), a Herdr space called `orders-api` with
three tabs (`api`, `db`, `tests`), and the folder `/tmp/orders-api`. They never touch any other board.

The board is built to show every feature: done, doing, blocked (with a reason), up next and dropped
tasks; a sub-task (`3a`); a task with a summary, goal, markdown description, steps, decisions, an
open question, a note and links (ticket, branch, PR); a custom next action; and three tabs on one
board, each with its own current task.

| Script | What it does |
|---|---|
| `seed.sh` | Creates the board `demo-api`, or empties it and fills it again. If the demo tabs are bound, it sets their current tasks too. Board only: no Herdr needed. |
| `stage.sh` | Runs `seed.sh`, makes the `orders-api` space with the `api`, `db` and `tests` tabs (each showing a short made-up agent session), binds them to `demo-api`, and opens the Listo panel. Then take screenshots with `herdr-app shot`. |
| `play.sh` | The GIF scene. Run it in the `api` tab while recording: a made-up agent finishes task 3 and the board updates live (steps ticked, a question asked and answered, a note, a PR link, the task done, the next one started). It re-seeds first, so every take starts the same. |
| `clean.sh` | Unbinds the demo tabs, closes the `orders-api` space, and removes the `demo-api` board (archive, then delete the archived file). |

```sh
scripts/demo/stage.sh      # set the scene, then screenshots
scripts/demo/play.sh       # in the api tab, while recording the GIF
scripts/demo/clean.sh      # remove everything
```

They need `listo` on PATH (`npm run install:local`) and, except `seed.sh`, the Herdr app running.
