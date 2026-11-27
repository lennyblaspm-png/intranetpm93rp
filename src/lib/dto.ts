import type { Officer } from "@/db/schema";

/** Retire les champs sensibles avant tout envoi vers le client. */
export function toSafeOfficer<T extends { passwordHash?: string | null }>(officer: T): Omit<T, "passwordHash"> {
  const clone = { ...officer } as T & { passwordHash?: string | null };
  delete clone.passwordHash;
  return clone;
}

export function toSafeOfficers<T extends { passwordHash?: string | null }>(list: T[]): Omit<T, "passwordHash">[] {
  return list.map(toSafeOfficer);
}
