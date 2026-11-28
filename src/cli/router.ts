// Maps "<thing> <verb>" (e.g. "task add") to a controller action, and parses and checks the
// params (positional count, which --flags each command takes).
import { type Args, usageError } from "./args.ts";
import { CliError, type Ctx } from "./context.ts";
import * as board from "./controllers/boardController.ts";
import * as task from "./controllers/taskController.ts";
import * as step from "./controllers/stepController.ts";
import * as question from "./controllers/questionController.ts";
import * as decision from "./controllers/decisionController.ts";
import * as note from "./controllers/noteController.ts";
import * as tab from "./controllers/tabController.ts";
import * as ui from "./controllers/uiController.ts";
import { TASK_ID_RULE } from "../domain/model.ts";
import { guideText, usageText } from "./presenters/guideText.ts";

interface Route {
  usage: string;
  /** A line `--help` prints under the usage (e.g. the task-id rule, for commands that make one). */
  note?: string;
  /** Allowed positional count. */
  min: number;
  max: number;
  /** --flags this command takes (besides --board). Each takes a value. */
  flags?: string[];
  /** --switches this command takes: no value (e.g. `view --all`). */
  switches?: string[];
  /** It acts on a board, so it takes --board (else --board is refused). */
  board?: true;
  run: (ctx: Ctx, a: Args) => Promise<string>;
}

const ID_NOTE = `a new <task-id> is ${TASK_ID_RULE}`;

/** In `board guide`'s order: reads, boards, the Herdr app, then each thing's verbs (add first).
 *  test/cli.test.ts checks every usage here appears in the guide. */
export const ROUTES: Record<string, Route> = {
  view: { usage: "board view [<task-id> | --all]", min: 0, max: 1, switches: ["all"], board: true, run: board.view },
  list: { usage: "board list", min: 0, max: 0, run: board.list },
  guide: { usage: "board guide", min: 0, max: 0, run: () => Promise.resolve(guideText()) },
  context: { usage: "board context [<task-id>]", min: 0, max: 1, board: true, run: board.context },

  create: { usage: 'board create <board-id> "title"', min: 2, max: 2, run: board.create },
  archive: { usage: "board archive <board-id>", min: 1, max: 1, run: board.archive },
  rename: { usage: 'board rename "title"', min: 1, max: 1, board: true, run: board.rename },

  "panel open": { usage: "board panel open", min: 0, max: 0, board: true, run: ui.open },
  "panel close": { usage: "board panel close", min: 0, max: 0, board: true, run: ui.close },
  "panel focus": { usage: "board panel focus [<task-id>]", min: 0, max: 1, board: true, run: ui.focus },
  "panel list": { usage: "board panel list", min: 0, max: 0, board: true, run: ui.list },
  expand: { usage: "board expand [<task-id>]", min: 0, max: 1, board: true, run: ui.expand },

  "task add": {
    usage: 'board task add [<task-id>] "title" [--after <task-id>]',
    note: ID_NOTE,
    min: 1,
    max: 2,
    flags: ["after"],
    board: true,
    run: task.add,
  },
  "task move": { usage: "board task move <task-id> --before|--after <task-id>", min: 1, max: 1, flags: ["before", "after"], board: true, run: task.move },
  "task rename": { usage: 'board task rename <task-id> "title"', min: 2, max: 2, board: true, run: task.rename },
  "task set-id": { usage: "board task set-id <task-id> <new-task-id>", note: ID_NOTE, min: 2, max: 2, board: true, run: task.setId },
  "task set-status": {
    usage: 'board task set-status <task-id> todo|doing|blocked|done|dropped [--reason "why"]',
    min: 2,
    max: 2,
    flags: ["reason"],
    board: true,
    run: task.setStatus,
  },
  "task set-summary": { usage: 'board task set-summary <task-id> "text"', min: 2, max: 2, board: true, run: task.setSummary },
  "task set-description": { usage: 'board task set-description <task-id> "markdown"', min: 2, max: 2, board: true, run: task.setDescription },
  "task set-goal": { usage: 'board task set-goal <task-id> "text"', min: 2, max: 2, board: true, run: task.setGoal },
  "task set-next": { usage: 'board task set-next <task-id> "text"', min: 2, max: 2, board: true, run: task.setNext },
  "task add-link": {
    usage: "board task add-link <task-id> ticket|pr|branch|<label> [--key <key>] [--url <url>]",
    min: 2,
    max: 2,
    flags: ["key", "url"],
    board: true,
    run: task.addLink,
  },
  "task remove-link": { usage: "board task remove-link <task-id> <link-number>", min: 2, max: 2, board: true, run: task.removeLink },
  "task remove": { usage: "board task remove <task-id>", min: 1, max: 1, board: true, run: task.remove },

  "step add": { usage: 'board step add <task-id> "text"', min: 2, max: 2, board: true, run: step.add },
  "step check": { usage: "board step check <task-id> <step-number>", min: 2, max: 2, board: true, run: step.check },
  "step uncheck": { usage: "board step uncheck <task-id> <step-number>", min: 2, max: 2, board: true, run: step.uncheck },
  "step rename": { usage: 'board step rename <task-id> <step-number> "text"', min: 3, max: 3, board: true, run: step.rename },
  "step remove": { usage: "board step remove <task-id> <step-number>", min: 2, max: 2, board: true, run: step.remove },

  "decision add": {
    usage: 'board decision add <task-id> "text" [--answers <question-id>]',
    min: 2,
    max: 2,
    flags: ["answers"],
    board: true,
    run: decision.add,
  },
  "decision rename": { usage: 'board decision rename <task-id> <decision-number> "text"', min: 3, max: 3, board: true, run: decision.rename },
  "decision remove": { usage: "board decision remove <task-id> <decision-number>", min: 2, max: 2, board: true, run: decision.remove },

  "question add": { usage: 'board question add <task-id> "text"', min: 2, max: 2, board: true, run: question.add },
  "question answer": { usage: "board question answer <task-id> <question-id>", min: 2, max: 2, board: true, run: question.answer },
  "question rename": { usage: 'board question rename <task-id> <question-id> "text"', min: 3, max: 3, board: true, run: question.rename },
  "question remove": { usage: "board question remove <task-id> <question-id>", min: 2, max: 2, board: true, run: question.remove },

  "note add": { usage: 'board note add <task-id> "markdown"', min: 2, max: 2, board: true, run: note.add },

  "tab bind": { usage: "board tab bind <board-id> [--tab <tab-id-or-name> --tab-name <name>]", min: 1, max: 1, flags: ["tab", "tab-name"], run: tab.bind },
  "tab unbind": { usage: "board tab unbind [--tab <tab-id-or-name> | --all <board-id>]", min: 0, max: 0, flags: ["tab", "all"], run: tab.unbind },
  "tab list": { usage: "board tab list", min: 0, max: 0, run: tab.list },
  "tab set-current-task": {
    usage: "board tab set-current-task <task-id> [--tab <tab-id-or-name>]",
    min: 1,
    max: 1,
    flags: ["tab"],
    run: tab.setCurrentTask,
  },
  "tab clear-current-task": { usage: "board tab clear-current-task [--tab <tab-id-or-name>]", min: 0, max: 0, flags: ["tab"], run: tab.clearCurrentTask },

  // Deprecated (Q21): `board tab set-current-task` / `clear-current-task` for this tab, plus a note.
  focus: { usage: "board focus <task-id> | --clear", min: 0, max: 1, switches: ["clear"], board: true, run: board.focus },
};

const THINGS = new Set(Object.keys(ROUTES).flatMap((k) => (k.includes(" ") ? [k.slice(0, k.indexOf(" "))] : [])));

/** The verb a thing means when given none: bare `board panel` is `board panel open`. */
const DEFAULT_VERB: Record<string, string> = { panel: "open" };

export interface Parsed {
  route: Route;
  name: string;
  args: Args;
  boardFlag: string | undefined;
}

const isHelp = (tok: string) => tok === "-h" || tok === "--help";
const SWITCHES = new Set(Object.values(ROUTES).flatMap((r) => r.switches ?? []));
const FLAGS = new Set(Object.values(ROUTES).flatMap((r) => r.flags ?? []));

/** Whether `--name` (written without =) is a switch, so it takes no value. A name that is a switch
 *  for one command and a flag for another (`view --all`, `tab unbind --all <board-id>`) follows
 *  the command when its words came first; before them, it's a switch unless a value follows it
 *  (`board --all view` and `board --all --board mi view` are switches). */
function isSwitch(name: string, pos: string[], next: string | undefined): boolean {
  if (!SWITCHES.has(name)) return false;
  if (!FLAGS.has(name)) return true;
  const cw = commandWords(pos);
  if (pos.length >= cw) return !ROUTES[pos.slice(0, cw).join(" ")]?.flags?.includes(name);
  return next === undefined || next.startsWith("--") || Object.hasOwn(ROUTES, next) || THINGS.has(next);
}

/** How many leading positionals are the command words: 1 (`view`), or 2 for `<thing> <verb>`. */
const commandWords = (pos: string[]) => (pos[0] !== undefined && THINGS.has(pos[0]) ? 2 : 1);

/** Splits argv into a route + args. Throws CliError (code 2) on bad usage.
 *  - Only tokens starting with "--" are flags, so a note like "- item" stays text; `--` ends flags.
 *  - `-h` / `--help` means help only as the first word (full usage) or right after the command
 *    words (that command's usage); anywhere else it's ordinary text. Help wins over argument checks.
 *  - `--board` is only for commands that act on a board, and can't be empty. */
export function parse(argv: string[]): Parsed | { help: string } {
  const pos: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === undefined) break;
    if (tok === "--") {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (isHelp(tok)) {
      if (pos.length === 0) return { help: usageText() };
      if (pos.length === commandWords(pos)) {
        const route = ROUTES[pos.join(" ")];
        if (route) return { help: routeHelp(route) };
      }
      if (pos.length === 1 && pos[0] !== undefined && THINGS.has(pos[0])) return { help: thingUsage(pos[0]) };
      pos.push(tok); // ordinary text
      continue;
    }
    if (tok.startsWith("--") && tok.length > 2) {
      const eq = tok.indexOf("=");
      const name = eq > 0 ? tok.slice(2, eq) : tok.slice(2);
      if (name in flags) throw new CliError(`--${name} given twice`, { code: 2 });
      if (eq < 0 && isSwitch(name, pos, argv[i + 1])) {
        flags[name] = true;
        continue;
      }
      const value = eq > 0 ? tok.slice(eq + 1) : argv[i + 1];
      if (value === undefined || (eq < 0 && value.startsWith("--")))
        throw new CliError(`--${name} needs a value (write --${name}=<value> if it starts with --)`, { code: 2 });
      if (eq < 0) i++;
      flags[name] = value;
      continue;
    }
    pos.push(tok);
  }

  const [first, ...more] = pos;
  if (first === undefined) return { help: usageText() };
  let name = first;
  let rest = more;
  if (THINGS.has(name)) {
    const [verb = DEFAULT_VERB[name], ...args] = rest;
    if (verb === undefined) throw new CliError(`board ${name} needs a verb: ${verbs(name)}`, { code: 2 });
    name = `${name} ${verb}`;
    rest = args;
  }
  const route = ROUTES[name];
  if (!route) {
    const [thing = name] = name.split(" ");
    const hint = THINGS.has(thing) ? `: ${verbs(thing)}` : " (board guide lists them)";
    throw new CliError(`unknown command "board ${name}"${hint}`, { code: 2 });
  }
  let boardFlag: string | undefined;
  if ("board" in flags) {
    if (!route.board) throw new CliError(`board ${name} doesn't act on a selected board, so it takes no --board`, { code: 2 });
    if (typeof flags.board !== "string" || flags.board === "") throw new CliError("--board needs a board-id", { code: 2 });
    boardFlag = flags.board;
    delete flags.board;
  }
  for (const [f, v] of Object.entries(flags)) {
    const ok = v === true ? route.switches?.includes(f) : route.flags?.includes(f);
    if (!ok) throw new CliError(`board ${name} has no --${f} (usage: ${route.usage})`, { code: 2 });
  }
  if (rest.length < route.min || rest.length > route.max) throw usageError(route);
  return { route, name, args: { pos: rest, flags, usage: route.usage }, boardFlag };
}

const verbsOf = (thing: string): string[] => Object.keys(ROUTES).filter((k) => k.startsWith(`${thing} `));

function verbs(thing: string): string {
  return verbsOf(thing)
    .map((k) => k.slice(thing.length + 1))
    .join(", ");
}

const routeHelp = (route: Route): string => (route.note ? `usage: ${route.usage}\n  ${route.note}` : `usage: ${route.usage}`);

/** `board <thing> --help`: the usage of each of its verbs, then their notes (each once). */
function thingUsage(thing: string): string {
  const routes = verbsOf(thing).flatMap((k) => (ROUTES[k] ? [ROUTES[k]] : []));
  const out = routes.map((r) => `usage: ${r.usage}`);
  for (const note of new Set(routes.flatMap((r) => (r.note ? [r.note] : [])))) out.push(`  ${note}`);
  const dflt = DEFAULT_VERB[thing];
  if (dflt) out.push(`(bare \`board ${thing}\` is \`board ${thing} ${dflt}\`)`);
  return out.join("\n");
}
