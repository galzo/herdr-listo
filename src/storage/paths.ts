// Where board data lives. TASKBOARD_DIR overrides it (tests, experiments);
// HERDR_APP_HOME moves Herdr's whole folder, as it does for the app.
import { homedir } from "node:os";
import { join } from "node:path";

export function appHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app");
}

export function boardsDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.TASKBOARD_DIR ?? join(appHome(env), "data", "boards");
}
