// Small text helpers the CLI's output and the mod's views share. Pure.

/** "1 task", "2 tasks". */
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
