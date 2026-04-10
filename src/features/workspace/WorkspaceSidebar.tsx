import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type FormEvent,
  type WheelEvent,
} from "react";
import { Building2, KeyRound, ListFilter, Loader2, Plus, RefreshCw, Star, Trash2, Upload, Download, User, Users, LogOut } from "lucide-react";
import type { Organization } from "../../lib/iiko/client";
import { SearchInput } from "../../components/ui/SearchInput";
import { Button } from "../../components/ui/Button";
import { CopyButton } from "../../components/ui/CopyButton";
import { Input } from "../../components/ui/Input";
import { confirmApiKeyDeletion } from "../../components/ui/ConfirmToast";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";
import { cn } from "../../lib/utils";
import { useApiKeySelectionStore } from "../../state/apiKeys";
import { useOrganizationStore } from "../../state/organization";
import { useOrganizationSearch, useOrganizationsQuery } from "../organizations/hooks";
import { downloadJson } from "../../lib/download";
import {
  useActiveApiKey,
  useApiKeysQuery,
  useCreateApiKeyMutation,
  useDeleteApiKeyMutation,
  useUpdateApiKeyMutation,
  useAutoSelectApiKey,
} from "../api-keys/hooks";
import type { ApiKeyRecord } from "../../lib/apiKeys/types";
import { UserMenu } from "../../components/auth/UserMenu";
import { UserManagement } from "../../components/auth/UserManagement";
import { useAuth } from "../../lib/auth/context";

type SidebarView = "keys" | "organizations";

export const WorkspaceSidebar = () => {
  useAutoSelectApiKey();
  const activeKey = useActiveApiKey();
  const { data: apiKeys = [], isLoading: keysLoading } = useApiKeysQuery();
  const { selectedOrganizationId, setOrganizationId } = useOrganizationStore();
  const { user: currentUser } = useAuth();
  const totalKeys = apiKeys.length;
  const [view, setView] = useState<SidebarView>("keys");
  
  // Отладка
  console.log('Current user:', currentUser);
  console.log('Is admin:', currentUser?.role === 'admin');
  const { data, isLoading, isFetching, error, refetch } = useOrganizationsQuery(activeKey?.apiLogin);
  const organizations = useMemo(() => data ?? [], [data]);
  const organizationCount = organizations.length;

  useEffect(() => {
    if (!activeKey && view === "organizations") {
      setView("keys");
    }
  }, [activeKey, view]);

  useEffect(() => {
    if (!activeKey) {
      if (selectedOrganizationId !== undefined) {
        setOrganizationId(undefined);
      }
      return;
    }

    if (!organizations.length) {
      if (selectedOrganizationId !== undefined) {
        setOrganizationId(undefined);
      }
      return;
    }

    if (!organizations.some((org) => org.id === selectedOrganizationId)) {
      setOrganizationId(organizations[0].id);
    }
  }, [activeKey, organizations, selectedOrganizationId, setOrganizationId]);

  const steps = [
    {
      id: "keys" as const,
      label: "Шаг 1",
      title: "API ключ",
      ready: Boolean(activeKey),
      helper: `${totalKeys} шт.`,
      icon: <KeyRound className="h-4 w-4" />,
    },
    {
      id: "organizations" as const,
      label: "Шаг 2",
      title: "Организация",
      ready: Boolean(selectedOrganizationId),
      helper: `${organizationCount} шт.`,
      icon: <Building2 className="h-4 w-4" />,
    },
  ];

  const preventPageScroll = (event: WheelEvent<HTMLElement>) => {
    event.stopPropagation();
    event.preventDefault();
  };

  return (
    <aside className="space-y-2 lg:sticky lg:top-0 lg:max-h-[calc(100vh-16px)] lg:overflow-y-auto">
      <section
        className="rounded-2xl border border-border/60 bg-surface/80 px-4 py-3.5 shadow-xl/10 backdrop-blur"
        onWheelCapture={preventPageScroll}
        onWheel={preventPageScroll}
      >
        <header className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.35em] text-text-muted">Рабочее меню</p>
            <h2 className="text-xl font-semibold text-text">Доступ к API</h2>
          </div>
          <div className="flex items-center gap-2">
            {currentUser?.role === "admin" && (
              <Button
                variant="ghost"
                size="sm"
                className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-surface-muted/30 p-2 text-accent hover:bg-accent/10"
                onClick={() => {
                  // Просто показываем/скрываем панель управления пользователями
                  const userPanel = document.getElementById('user-management-panel');
                  if (userPanel) {
                    userPanel.style.display = userPanel.style.display === 'none' ? 'block' : 'none';
                  }
                }}
              >
                <Users className="h-4 w-4" />
              </Button>
            )}
            <UserMenu />
          </div>
        </header>

        <div className="flex gap-1.5 rounded-3xl bg-surface-muted/80 p-1">
          {steps.map((step) => {
            const isActive = view === step.id;
            const disabled = step.id === "organizations" && !activeKey;
            return (
              <button
                key={step.id}
                type="button"
                className={cn(
                  "flex flex-1 items-center justify-between rounded-2xl px-3 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-[rgba(124,92,255,0.25)]",
                  isActive ? "bg-accent/70 text-white/90" : "text-text-muted hover:text-text",
                  disabled && "cursor-not-allowed opacity-50",
                )}
                onClick={() => !disabled && setView(step.id)}
                disabled={disabled}
              >
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  {step.icon}
                  {step.title}
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-[0.35em] pl-1.5">
                  {step.helper}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          {view === "keys" ? (
            <KeyPanel keys={apiKeys} isLoading={keysLoading} />
          ) : (
            <OrganizationPanel
              organizations={organizations}
              isLoading={isLoading}
              isFetching={isFetching}
              error={error}
              onRefresh={() => refetch()}
            />
          )}
        </div>
        
        {/* Отдельная панель управления пользователями для админа */}
        {currentUser?.role === "admin" && (
          <div id="user-management-panel" className="mt-6" style={{ display: 'none' }}>
            <UserManagement />
          </div>
        )}
      </section>
    </aside>
  );
};

const KeyPanel = ({
  keys,
  isLoading,
}: {
  keys: ApiKeyRecord[];
  isLoading: boolean;
}) => {
  const [query, setQuery] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeKeyId = useApiKeySelectionStore((state) => state.activeKeyId);
  const selectKey = useApiKeySelectionStore((state) => state.selectKey);
  const updateKeyMutation = useUpdateApiKeyMutation();
  const deleteKeyMutation = useDeleteApiKeyMutation();
  const createKeyMutation = useCreateApiKeyMutation();

  const orderedKeys = useMemo(() => {
    return [...keys].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [keys]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return orderedKeys.filter((key) => {
      if (onlyFavorites && !key.favorite) return false;
      if (!normalized) return true;
      return (
        key.name.toLowerCase().includes(normalized) ||
        key.apiLogin.toLowerCase().includes(normalized)
      );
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

  const handleJsonUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.keys) ? parsed.keys : [];
      if (!Array.isArray(list)) {
        showErrorToast("Некорректный формат JSON");
        return;
      }
      let imported = 0;
      for (const item of list) {
        if (
          item &&
          typeof item.name === "string" &&
          typeof item.apiLogin === "string" &&
          !keys.some((key) => key.apiLogin === item.apiLogin.trim())
        ) {
          try {
            await createKeyMutation.mutateAsync({
              name: item.name.trim(),
              apiLogin: item.apiLogin.trim(),
            });
            imported += 1;
          } catch (error) {
            showErrorToast(
              `Не удалось импортировать ключ "${item.name}"`,
              error instanceof Error ? error.message : undefined,
            );
          }
        }
      }
      if (imported === 0) {
        showErrorToast("Новые ключи не найдены в файле");
      } else {
        showSuccessToast(`Импортировано ключей: ${imported}`);
      }
    } catch (error) {
      showErrorToast("Не удалось прочитать JSON", error instanceof Error ? error.message : undefined);
    } finally {
      event.target.value = "";
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" className="inline-flex items-center gap-2" onClick={() => setShowForm((prev) => !prev)}>
          <Plus className="h-4 w-4" />
          {showForm ? "Свернуть" : "Добавить"}
        </Button>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.35em]",
            onlyFavorites ? "border-accent/70 bg-accent/10 text-accent" : "border-border text-text-muted hover:text-text",
          )}
          onClick={() => setOnlyFavorites((prev) => !prev)}
        >
          <ListFilter className="h-3.5 w-3.5" />
          {onlyFavorites ? "Избранные" : "Все"}
        </button>
      </div>

      {showForm && <QuickAddKeyForm keys={keys} onSuccess={() => setShowForm(false)} />}

      <div className="flex items-center gap-1.5">
        <SearchInput
          className="flex-1 min-w-[160px]"
          placeholder="Название или ключ"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="inline-flex items-center gap-1 rounded-xl border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-[0.35em] text-text"
          onClick={() => downloadJson(keys, "api-keys.json")}
          disabled={!keys.length}
        >
          <Download className="h-3 w-3" />
          JSON
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="inline-flex items-center gap-1 rounded-xl border border-border px-1.5 py-1 text-[10px] font-semibold uppercase tracking-[0.35em] text-text"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3 w-3" />
          JSON
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={handleJsonUpload}
        />
      </div>

      <div className="max-h-[360px] space-y-4 overflow-y-auto pr-1">
        {isLoading && (
          <p className="rounded-2xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-text-muted">
            Загружаем список ключей...
          </p>
        )}

        {!isLoading && keys.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-text-muted">
            Ключей пока нет. Добавьте первый.
          </p>
        )}

        {filtered.map((record) => (
          <KeyCard
            key={record.id}
            record={record}
            active={record.id === activeKeyId}
            onSelect={() => selectKey(record.id)}
            onToggleFavorite={() =>
              updateKeyMutation.mutate({
                id: record.id,
                payload: { favorite: !record.favorite },
              })
            }
            onDelete={() => handleDelete(record.id)}
          />
        ))}
      </div>
    </div>
  );
};

const KeyCard = ({
  record,
  active,
  onSelect,
  onToggleFavorite,
  onDelete,
}: {
  record: ApiKeyRecord;
  active: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
}) => {
  return (
  <article
    role="button"
    tabIndex={0}
    onClick={onSelect}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect();
      }
    }}
    className={cn(
      "space-y-4 rounded-2xl border px-4 py-4 text-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30",
      active ? "border-accent/70 bg-accent/5" : "border-border bg-surface-muted/80 hover:border-accent/40",
    )}
  >
    <div className="w-full text-left">
      <p className="break-words text-base font-semibold text-text">{record.name}</p>
      <p className="break-all font-mono text-xs text-text-muted">{record.apiLogin}</p>
    </div>
    <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-text-muted">
      <div className="flex flex-wrap items-center gap-3">
        <IconButton
          aria-label={record.favorite ? "Убрать из избранного" : "В избранное"}
          onClick={onToggleFavorite}
        >
          <Star className={cn("h-4 w-4", record.favorite ? "fill-accent text-accent" : "text-text-muted")} />
        </IconButton>
        <CopyButton
          value={record.apiLogin}
          hideLabel
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-surface-highlight/60 p-0 text-text"
          onClick={(event) => event.stopPropagation()}
        />
        <IconButton aria-label="Удалить ключ" onClick={onDelete}>
          <Trash2 className="h-4 w-4 text-danger" />
        </IconButton>
      </div>
    </div>
  </article>
  );
};

const OrganizationPanel = ({
  organizations,
  isLoading,
  isFetching,
  error,
  onRefresh,
}: {
  organizations: Organization[];
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
  onRefresh: () => void;
}) => {
  const { selectedOrganizationId, setOrganizationId } = useOrganizationStore();
  const [query, setQuery] = useState("");
  const filtered = useOrganizationSearch(organizations, query);

  if (organizations.length === 0 && !isLoading) {
    return (
      <div className="rounded-2xl border border-dashed border-border/70 bg-surface-muted/70 p-5 text-sm text-text-muted">
        Нет данных. Обновите список или проверьте ключ.
        <div className="mt-3">
          <Button type="button" variant="secondary" size="sm" className="inline-flex items-center gap-2" onClick={onRefresh}>
            <RefreshCw className="h-4 w-4" />
            Обновить
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-[200px] flex-1 items-center gap-2">
          <SearchInput
            className="flex-1"
            placeholder="Название или ID"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={isLoading}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="inline-flex items-center gap-2 border border-border"
            onClick={() => downloadJson(organizations, "organizations.json")}
            disabled={!organizations.length}
          >
            <Download className="h-4 w-4" />
            JSON
          </Button>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="inline-flex items-center gap-2"
          onClick={onRefresh}
          disabled={isFetching}
        >
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Обновить
        </Button>
      </div>

      {Boolean(error) && (
        <p className="rounded-2xl border border-danger/50 bg-danger/5 px-4 py-3 text-sm text-danger">
          {String(error)}
        </p>
      )}

      {isLoading && (
        <div className="flex items-center gap-2 rounded-2xl border border-border/60 px-4 py-3 text-sm text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Загружаем организации...
        </div>
      )}

      <div className="max-h-[360px] space-y-4 overflow-y-auto pr-1">
        {!isLoading && filtered.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-text-muted">
            {query ? "Ничего не найдено" : "Список пуст"}
          </p>
        )}

        {filtered.map((organization) => {
          const isActive = selectedOrganizationId === organization.id;
          return (
            <button
              key={organization.id}
              type="button"
              className={cn(
                "flex w-full items-center justify-between rounded-3xl border px-5 py-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30",
                isActive ? "border-accent/60 bg-accent/10 shadow-glow/30" : "border-border bg-surface-muted/80 hover:border-accent/40",
              )}
              onClick={() => setOrganizationId(organization.id)}
            >
              <div>
                <p className="text-base font-semibold text-text">{organization.name}</p>
                <p className="font-mono text-xs text-text-muted">{organization.id}</p>
              </div>
              <span
                className={cn(
                  "rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-[0.35em] whitespace-nowrap",
                  isActive ? "bg-accent text-white" : "border border-border/60 text-text-muted",
                )}
              >
                {isActive ? "Текущая" : "Выбрать"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const QuickAddKeyForm = ({ keys, onSuccess }: { keys: ApiKeyRecord[]; onSuccess?: () => void }) => {
  const createKeyMutation = useCreateApiKeyMutation();
  const selectKey = useApiKeySelectionStore((state) => state.selectKey);
  const [name, setName] = useState("");
  const [apiLogin, setApiLogin] = useState("");
  const [errors, setErrors] = useState<{ name?: string; apiLogin?: string }>({});
  const isSubmitting = createKeyMutation.isPending;

  const validate = () => {
    const nextErrors: typeof errors = {};
    if (name.trim().length < 2) nextErrors.name = "Минимум 2 символа";
    if (apiLogin.trim().length < 4) nextErrors.apiLogin = "Введите ключ";
    return { nextErrors };
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { nextErrors } = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const exists = keys.some(
      (key) => key.apiLogin.trim() === apiLogin.trim() && key.name.trim() === name.trim(),
    );

    if (exists) {
      showErrorToast("Такой ключ уже сохранён");
      return;
    }

    createKeyMutation.mutate(
      { name: name.trim(), apiLogin: apiLogin.trim() },
      {
        onSuccess: (record) => {
          selectKey(record.id);
          setName("");
          setApiLogin("");
          setErrors({});
          onSuccess?.();
          showSuccessToast("Ключ сохранён");
        },
        onError: (error: Error) => {
          showErrorToast("Не удалось сохранить ключ", error.message);
        },
      },
    );
  };

  return (
    <form className="space-y-4 rounded-2xl border border-border/60 bg-surface-muted/70 p-5" onSubmit={handleSubmit}>
      <div>
        <Input
          label="Название"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Например: Горыныч Москва"
        />
        {errors.name && <p className="mt-1 text-xs text-danger">{errors.name}</p>}
      </div>
      <div>
        <Input
          label="API ключ"
          value={apiLogin}
          onChange={(event) => setApiLogin(event.target.value)}
          placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
        />
        {errors.apiLogin && <p className="mt-1 text-xs text-danger">{errors.apiLogin}</p>}
      </div>
      <Button type="submit" size="sm" block disabled={isSubmitting}>
        Сохранить
      </Button>
    </form>
  );
};

const IconButton = ({ children, onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-surface-highlight/60 text-text-muted transition hover:text-text"
    onClick={(event) => {
      event.stopPropagation();
      onClick?.(event);
    }}
    {...props}
  >
    {children}
  </button>
);
