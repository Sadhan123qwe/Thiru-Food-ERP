import { conflict } from "@/domain/errors";
import { isUniqueViolation } from "@/lib/http/database-error";

/**
 * Creates a document at most once per client key. Two simultaneous requests race on
 * the unique index; the loser finds and returns the winner's document.
 */
export async function createOnce<T extends { ownerId: string }>(
  key: string | undefined,
  userId: string,
  find: (key: string) => Promise<T | null>,
  create: () => Promise<T>,
): Promise<T> {
  const existing = async () => {
    const found = key ? await find(key) : null;
    if (found && found.ownerId !== userId) throw conflict("KEY_IN_USE", "This request was already used. Reload the page.");
    return found;
  };
  const before = await existing();
  if (before) return before;
  try {
    return await create();
  } catch (error) {
    if (isUniqueViolation(error)) {
      const winner = await existing();
      if (winner) return winner;
    }
    throw error;
  }
}
