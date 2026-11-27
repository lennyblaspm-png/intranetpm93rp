export interface OfficerIdentityLike {
  grade: string;
  matricule: string;
  firstName?: string | null;
  lastName?: string | null;
  nomP?: string | null;
}

export interface DiscordOfficerIdentity {
  grade: string;
  matricule: string;
  nomP: string;
  firstName: string;
  lastName: string;
}

export function parseDiscordOfficerNickname(
  nickname: string
): DiscordOfficerIdentity | null {
  const parts = nickname.split("|").map((part) => part.trim());
  if (parts.length !== 3 || parts.some((part) => !part)) return null;

  const [grade, matricule, rawNomP] = parts;
  if (grade.length > 80 || matricule.length > 64 || rawNomP.length > 80) {
    return null;
  }

  const names = parseNomPToNames(rawNomP);
  if (!names.firstName || !names.lastName || names.nomP.includes(" ")) {
    return null;
  }

  return {
    grade,
    matricule,
    nomP: names.nomP,
    firstName: names.firstName,
    lastName: names.lastName,
  };
}

export function computeNomP(officer: {
  firstName?: string | null;
  lastName?: string | null;
  nomP?: string | null;
}): string {
  if (officer.nomP && officer.nomP.trim()) {
    return officer.nomP.trim().toUpperCase();
  }
  const last = (officer.lastName || "").trim().toUpperCase();
  const firstInitial = (officer.firstName || "").trim().charAt(0).toUpperCase();
  if (last && firstInitial) return `${last}.${firstInitial}`;
  return last || (officer.firstName || "AGENT").trim().toUpperCase();
}

export function formatGradeRioNomP(officer: OfficerIdentityLike): string {
  const grade = (officer.grade || "").trim() || "Gardien";
  const rio = (officer.matricule || "").trim().toUpperCase();
  const nomP = computeNomP(officer);
  return `${grade} | ${rio} | ${nomP}`;
}

export function parseNomPToNames(rawNomP: string): {
  nomP: string;
  firstName: string;
  lastName: string;
} {
  const cleaned = rawNomP.trim().replace(/\s+/g, " ");
  const upper = cleaned.toUpperCase();
  if (cleaned.includes(".")) {
    const [rawLast, rawInitial] = cleaned.split(".");
    const last = (rawLast || cleaned).trim();
    const initial = (rawInitial || "").trim().toUpperCase();
    const formattedLast = last
      ? last.charAt(0).toUpperCase() + last.slice(1).toLowerCase()
      : "Agent";
    return {
      nomP: `${last.toUpperCase()}.${initial || "X"}`,
      firstName: initial ? `${initial}.` : "",
      lastName: formattedLast,
    };
  }
  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0];
    const last = parts.slice(1).join(" ");
    return {
      nomP: `${last.toUpperCase()}.${first.charAt(0).toUpperCase()}`,
      firstName: first,
      lastName: last,
    };
  }
  return {
    nomP: upper,
    firstName: "",
    lastName: cleaned,
  };
}
