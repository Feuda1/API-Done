const API_BASE = typeof import.meta !== "undefined" ? import.meta.env?.VITE_APP_API_BASE ?? "" : "";

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const url = `${API_BASE}${path}`;
  const token = localStorage.getItem('auth_token');
  
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...(init?.headers ?? {}),
  };

  const response = await fetch(url, {
    headers,
    ...init,
  });

  const rawText = await response.text();

  if (!response.ok) {
    const errorData = rawText ? JSON.parse(rawText) : { message: response.statusText };
    throw new Error(errorData.message || response.statusText);
  }

  if (response.status === 204 || rawText === "") {
    return undefined as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    return rawText as unknown as T;
  }
};

export type User = {
  id: string;
  name: string;
  role: "admin" | "user";
};

export type AuthResponse = {
  user: User;
  token: string;
};

export type LoginPayload = {
  name: string;
  password: string;
};

export type RegisterPayload = {
  name: string;
  password: string;
};

export const login = async (payload: LoginPayload): Promise<AuthResponse> => {
  return request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const register = async (payload: RegisterPayload): Promise<AuthResponse> => {
  return request<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const getCurrentUser = async (): Promise<User> => {
  return request<User>("/api/auth/me");
};

// Функции для управления пользователями (только для админа)
export const getUsers = async (): Promise<User[]> => {
  return request<User[]>("/api/admin/users");
};

export const createUser = async (payload: RegisterPayload): Promise<User> => {
  return request<User>("/api/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const deleteUser = async (id: string): Promise<void> => {
  return request<void>(`/api/admin/users/${id}`, {
    method: "DELETE",
  });
};