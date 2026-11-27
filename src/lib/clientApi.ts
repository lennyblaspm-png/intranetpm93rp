"use client";

const STORAGE_KEY = "pm_tutor_session_token";
let memoryToken: string | null = null;

export function getClientSessionToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  try {
    const stored =
      window.sessionStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      memoryToken = stored;
      return stored;
    }
  } catch {
    // Stockage éventuellement bloqué dans un iframe strict : on conserve memoryToken
  }
  return null;
}

export function setClientSessionToken(token: string | null): void {
  memoryToken = token;
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(STORAGE_KEY, token);
      window.localStorage.setItem(STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignorer si le navigateur bloque le stockage dans l'iframe
  }
}

export function clearClientSessionToken(): void {
  setClientSessionToken(null);
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getClientSessionToken();
  if (token) {
    if (!headers.has("X-PM-Session")) {
      headers.set("X-PM-Session", token);
    }
    if (!headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: "include",
  });
}
