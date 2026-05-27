"use client";

/**
 * Tiny API client. Holds the JWT in memory + localStorage and
 * attaches it to every request. No third-party state library --
 * the app is small enough that this is clearer.
 */

const API = "http://localhost:3001";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("willmaker_token");
}

export function setToken(token: string) {
  localStorage.setItem("willmaker_token", token);
}

export function clearToken() {
  localStorage.removeItem("willmaker_token");
}

async function request(path: string, options: RequestInit = {}) {
  const token = getToken();
  const res = await fetch(`${API}/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let body: any = {};
    try {
      body = await res.json();
    } catch {
      /* non-json error */
    }
    const err: any = new Error(
      body.message || `Request failed (${res.status})`,
    );
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  signup: (email: string, password: string) =>
    request("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  login: (email: string, password: string) =>
    request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  listWills: () => request("/wills"),
  createWill: () => request("/wills", { method: "POST" }),
  getWill: (id: string) => request(`/wills/${id}`),
  getInterview: (id: string) => request(`/wills/${id}/interview`),
  sendMessage: (id: string, message: string) =>
    request(`/wills/${id}/interview`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  complete: (id: string) =>
    request(`/wills/${id}/complete`, { method: "POST" }),
  documentUrl: (id: string) => `${API}/api/wills/${id}/document`,
};

/** PDF download needs the auth header, so fetch as a blob. */
export async function downloadDocument(id: string) {
  const token = getToken();
  const res = await fetch(api.documentUrl(id), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Could not download the document");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `will-${id}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
