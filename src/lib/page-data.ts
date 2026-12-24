import { z } from "zod";
import { DomainError } from "@/domain/errors";

/** Loads a record for a page; unknown or malformed ids show the "not found" page. */
export async function orNotFound<T>(id: string, load: () => Promise<T>, notFound: () => never): Promise<T> {
  if (!z.uuid().safeParse(id).success) notFound();
  try {
    return await load();
  } catch (error) {
    if (error instanceof DomainError && error.status === 404) notFound();
    throw error;
  }
}
