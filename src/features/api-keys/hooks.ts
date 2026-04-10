import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createApiKey,
  deleteApiKey,
  fetchApiKeys,
  updateApiKey,
} from "../../lib/apiKeys/api";
import type {
  ApiKeyRecord,
  CreateApiKeyPayload,
  UpdateApiKeyPayload,
} from "../../lib/apiKeys/types";
import { useApiKeySelectionStore } from "../../state/apiKeys";

export const apiKeyQueryKeys = {
  all: ["api-keys"] as const,
};

export const useApiKeysQuery = () => {
  return useQuery<ApiKeyRecord[]>({
    queryKey: apiKeyQueryKeys.all,
    queryFn: fetchApiKeys,
    staleTime: 5 * 1000,
  });
};

export const useCreateApiKeyMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateApiKeyPayload) => createApiKey(payload),
    onSuccess: (created) => {
      queryClient.setQueryData<ApiKeyRecord[]>(apiKeyQueryKeys.all, (prev = []) => [
        ...prev,
        created,
      ]);
    },
  });
};

export const useUpdateApiKeyMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateApiKeyPayload }) =>
      updateApiKey(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData<ApiKeyRecord[]>(apiKeyQueryKeys.all, (prev = []) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    },
  });
};

export const useDeleteApiKeyMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteApiKey(id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<ApiKeyRecord[]>(apiKeyQueryKeys.all, (prev = []) =>
        prev.filter((item) => item.id !== id),
      );
    },
  });
};

export const useActiveApiKey = () => {
  const activeKeyId = useApiKeySelectionStore((state) => state.activeKeyId);
  const { data: keys = [] } = useApiKeysQuery();
  return keys.find((key) => key.id === activeKeyId);
};

export const useAutoSelectApiKey = () => {
  const activeKeyId = useApiKeySelectionStore((state) => state.activeKeyId);
  const selectKey = useApiKeySelectionStore((state) => state.selectKey);
  const { data: keys = [] } = useApiKeysQuery();

  useEffect(() => {
    if (!activeKeyId && keys.length) {
      selectKey(keys[0].id);
    }
  }, [activeKeyId, keys, selectKey]);
};
