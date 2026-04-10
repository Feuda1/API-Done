import { useMemo, useState } from "react";
import { Fingerprint, KeyRound, ListFilter, Star, Trash2 } from "lucide-react";
import * as ScrollArea from "@radix-ui/react-scroll-area";
import { SearchInput } from "../../components/ui/SearchInput";
import { CopyButton } from "../../components/ui/CopyButton";
import { cn, formatDateTime } from "../../lib/utils";
import { AddKeyCard } from "./AddKeyCard";
import { confirmApiKeyDeletion } from "../../components/ui/ConfirmToast";
import {
  useApiKeysQuery,
  useDeleteApiKeyMutation,
  useUpdateApiKeyMutation,
  useAutoSelectApiKey,
} from "./hooks";
import { useApiKeySelectionStore } from "../../state/apiKeys";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";

type KeyVaultPanelProps = {
  variant?: "full" | "panel";
};

export const KeyVaultPanel = ({ variant = "full" }: KeyVaultPanelProps) => {
  useAutoSelectApiKey();
  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const { data: keys = [], isLoading } = useApiKeysQuery();
  const activeKeyId = useApiKeySelectionStore((state) => state.activeKeyId);
  const selectKey = useApiKeySelectionStore((state) => state.selectKey);
  const updateKeyMutation = useUpdateApiKeyMutation();
  const deleteKeyMutation = useDeleteApiKeyMutation();

  const orderedKeys = useMemo(() => {
    return [...keys].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      if (a.lastUsedAt && b.lastUsedAt) {
        return new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime();
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [keys]);

  const filteredKeys = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return orderedKeys.filter((key) => {
      if (onlyFavorites && !key.favorite) return false;
      if (!normalized) return true;
      return key.name.toLowerCase().includes(normalized) || key.apiLogin.toLowerCase().includes(normalized);
    });
  }, [orderedKeys, query, onlyFavorites]);

  const handleDelete = (id: string) => {
    const record = keys.find((key) => key.id === id);
    if (!record) return;

    confirmApiKeyDeletion({
      name: record.name,
      onConfirm: () => {
        deleteKeyMutation.mutate(id, {
          onSuccess: () => {
            if (activeKeyId === id) {
              selectKey(undefined);
            }
            showSuccessToast("Ключ удалён");
          },
          onError: (error: Error) => {
            showErrorToast("Не удалось удалить ключ", error.message);
          },
        });
      },
    });
  };

  const isPanel = variant === "panel";

  return (
    <section className={cn("space-y-6", isPanel && "space-y-5")}>
      <AddKeyCard collapsible />

      <header className={cn("flex flex-wrap items-center justify-between gap-4", isPanel && "pt-1")}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-text-muted">Ключи</p>
            <h2 className="text-xl font-semibold">API Vault</h2>
          </div>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-border/70 px-4 py-1 text-xs uppercase tracking-[0.3em] text-text-muted">
          {isLoading ? "…" : keys.length}
        </span>
      </header>

      <div className="rounded-2xl border border-border/60 bg-surface-muted/30 p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-[200px] flex-1">
            <SearchInput
              placeholder="Поиск по названию или ключу"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em] transition",
              onlyFavorites
                ? "border-accent/70 bg-accent/10 text-accent"
                : "border-border bg-surface-muted text-text-muted hover:text-text",
            )}
            onClick={() => setOnlyFavorites((prev) => !prev)}
          >
            <ListFilter className="h-3.5 w-3.5" />
            {onlyFavorites ? "Избранные" : "Все"}
          </button>
          <span className="text-xs uppercase tracking-[0.35em] text-text-muted">
            {filteredKeys.length} / {keys.length}
          </span>
        </div>
      </div>

      <ScrollArea.Root className="h-[460px] rounded-2xl border border-border/60 bg-surface-muted/30 p-3">
        <ScrollArea.Viewport className="h-full w-full">
          <div className="space-y-4 pr-3">
            {isLoading && (
              <p className="rounded-2xl border border-dashed border-border/60 px-6 py-5 text-sm text-text-muted">
                Загружаем ключи...
              </p>
            )}

            {!isLoading && keys.length === 0 && (
              <p className="rounded-2xl border border-dashed border-border/60 px-6 py-5 text-sm text-text-muted">
                Ключей пока нет.
              </p>
            )}

            {keys.length > 0 && filteredKeys.length === 0 && (
              <p className="rounded-2xl border border-dashed border-border/60 px-6 py-5 text-sm text-text-muted">
                По фильтру ничего не найдено.
              </p>
            )}

            {filteredKeys.map((key) => {
              return (
                <div
                  key={key.id}
                  className={cn(
                    "flex flex-col gap-5 rounded-2xl border border-border/80 bg-gradient-to-br from-surface to-surface-highlight p-5 transition",
                    activeKeyId === key.id && "border-accent/60 shadow-glow",
                  )}
                  role="button"
                tabIndex={0}
                onClick={() => selectKey(key.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectKey(key.id);
                  }
                }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.3em]",
                      activeKeyId === key.id
                        ? "border-accent/70 bg-accent/10 text-accent"
                        : "border-border bg-surface-muted text-text-muted",
                    )}
                  >
                    {activeKeyId === key.id ? "Активный" : "Нажмите для выбора"}
                  </span>

                  <button
                    type="button"
                    className={cn(
                      "rounded-full border border-border bg-surface-muted p-2 transition",
                      key.favorite ? "text-accent" : "text-text-muted hover:text-text",
                    )}
                    onClick={(event) => {
                      event.stopPropagation();
                      updateKeyMutation.mutate({
                        id: key.id,
                        payload: { favorite: !key.favorite },
                      });
                    }}
                    aria-label="Избранное"
                  >
                    <Star className={cn("h-4 w-4", key.favorite && "fill-accent")} />
                  </button>

                  <button
                    type="button"
                    className="rounded-full border border-border bg-surface-muted p-2 text-danger transition hover:text-white"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDelete(key.id);
                    }}
                    aria-label="Удалить ключ"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid gap-3 text-sm text-text-muted md:grid-cols-2">
                  <div className="space-y-1">
                    <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-text-subtle">
                      <KeyRound className="h-3.5 w-3.5" />
                      Название
                    </p>
                    <p className="text-base text-text break-words">{key.name}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-text-subtle">
                      <Fingerprint className="h-3.5 w-3.5" />
                      API ключ
                    </p>
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-surface-muted px-3 py-2">
                      <p
                        className="font-mono text-sm text-text"
                        style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                        title={key.apiLogin}
                      >
                        {key.apiLogin}
                      </p>
                      <CopyButton
                        value={key.apiLogin}
                        onClick={(event) => event.stopPropagation()}
                        className="h-8 px-2 text-[10px]"
                      />
                    </div>
                  </div>
                </div>

                <p className="text-xs text-text-subtle">Добавлен: {formatDateTime(key.createdAt)}</p>
              </div>
            );
            })}
          </div>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar
          className="flex touch-none select-none rounded-full bg-surface-highlight/40 p-0.5"
          orientation="vertical"
        >
          <ScrollArea.Thumb className="relative flex-1 rounded-full bg-accent/60" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </section>
  );
};
