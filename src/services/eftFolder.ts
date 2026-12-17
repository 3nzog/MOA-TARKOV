// Why the game's folder is no good: the codes of src-tauri/src/eft_config.rs,
// said in the player's language.
const CODES = ['logs-not-found', 'root-missing', 'root-without-logs', 'root-no-game-logs', 'save-failed'];

/** The sentence for a folder error, or null when `e` is something else. */
export function folderError(e: unknown, t: (key: string) => string): string | null {
  const code = e instanceof Error ? e.message : String(e);
  return CODES.includes(code) ? t(`errors.folder.${code}`) : null;
}
