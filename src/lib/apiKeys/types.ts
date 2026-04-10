export type ApiKeyRecord = {
  id: string;
  name: string;
  apiLogin: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string | null;
};

export type CreateApiKeyPayload = {
  name: string;
  apiLogin: string;
  favorite?: boolean;
};

export type UpdateApiKeyPayload = Partial<{
  name: string;
  apiLogin: string;
  favorite: boolean;
  lastUsedAt: string;
}>;
