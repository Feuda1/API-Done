import type { ApiKeyRecord, CreateApiKeyPayload, UpdateApiKeyPayload } from "./types";

const API_BASE = typeof import.meta !== "undefined" ? import.meta.env?.VITE_APP_API_BASE ?? "" : "";
const DEBUG_LOGS = true; // enable detailed logging for all API key storage requests

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const url = `${API_BASE}${path}`;
  const token = localStorage.getItem('auth_token');
  
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...(init?.headers ?? {}),
  };

  if (DEBUG_LOGS) {
    console.log("[api] Request", init?.method ?? "GET", url);
    console.log("[api] Headers", headers);
    if (init?.body) {
      console.log("[api] Body", init.body);
    }
  }

  const response = await fetch(url, {
    headers,
    ...init,
  });

  const rawText = await response.text();

  if (DEBUG_LOGS) {
    console.log("[api] Response", response.status, response.statusText, url);
    console.log("[api] Raw body", rawText);
  }

  if (!response.ok) {
    throw new Error(rawText || response.statusText);
  }

  if (response.status === 204 || rawText === "") {
    return undefined as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    // fall back to plain text if JSON parsing fails
    return rawText as unknown as T;
  }
};

export const fetchApiKeys = async (): Promise<ApiKeyRecord[]> => {
  return request<ApiKeyRecord[]>("/api/keys");
};

export const createApiKey = async (payload: CreateApiKeyPayload): Promise<ApiKeyRecord> => {
  return request<ApiKeyRecord>("/api/keys", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const updateApiKey = async (
  id: string,
  payload: UpdateApiKeyPayload,
): Promise<ApiKeyRecord> => {
  return request<ApiKeyRecord>(`/api/keys/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
};

export const deleteApiKey = async (id: string): Promise<void> => {
  await request<void>(`/api/keys/${id}`, {
    method: "DELETE",
  });
};
