import { useState, useEffect } from "react";
import { User, Plus, Trash2, Shield } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { useAuth } from "../../lib/auth/context";
import { getUsers, createUser, deleteUser, type User as UserType } from "../../lib/auth/api";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";
import { cn } from "../../lib/utils";

export const UserManagement = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newUser, setNewUser] = useState({ name: "", password: "" });
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      const data = await getUsers();
      setUsers(data);
    } catch (error: any) {
      showErrorToast("Ошибка загрузки пользователей", error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.name || !newUser.password || newUser.password.length < 6) {
      showErrorToast("Ошибка", "Имя и пароль (минимум 6 символов) обязательны");
      return;
    }

    setIsCreating(true);
    try {
      const created = await createUser(newUser);
      setUsers([...users, created]);
      setNewUser({ name: "", password: "" });
      setShowAddForm(false);
      showSuccessToast("Пользователь создан");
    } catch (error: any) {
      showErrorToast("Ошибка создания пользователя", error.message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    if (!confirm(`Удалить пользователя "${name}"?`)) return;

    try {
      await deleteUser(id);
      setUsers(users.filter(u => u.id !== id));
      showSuccessToast("Пользователь удален");
    } catch (error: any) {
      showErrorToast("Ошибка удаления пользователя", error.message);
    }
  };

  if (currentUser?.role !== "admin") {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-text-muted">Управление</p>
            <h2 className="text-xl font-semibold">Пользователи</h2>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          className="inline-flex items-center gap-2"
          onClick={() => setShowAddForm(!showAddForm)}
        >
          <Plus className="h-4 w-4" />
          Добавить
        </Button>
      </div>

      {showAddForm && (
        <form onSubmit={handleCreateUser} className="rounded-2xl border border-border/60 bg-surface-muted/30 p-4">
          <h3 className="mb-4 text-lg font-semibold">Новый пользователь</h3>
          <div className="space-y-4">
            <div>
              <label htmlFor="new-name" className="mb-2 block text-sm font-medium text-text">
                Имя
              </label>
              <Input
                id="new-name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                placeholder="Имя пользователя"
                required
              />
            </div>
            <div>
              <label htmlFor="new-password" className="mb-2 block text-sm font-medium text-text">
                Пароль
              </label>
              <Input
                id="new-password"
                type="password"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                placeholder="Минимум 6 символов"
                required
                minLength={6}
              />
            </div>
          </div>
          <div className="mt-6 flex gap-2">
            <Button type="submit" disabled={isCreating}>
              {isCreating ? "Создание..." : "Создать"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowAddForm(false)}
            >
              Отмена
            </Button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-border/60 bg-surface-muted/30 p-4">
        {isLoading ? (
          <p className="text-center text-text-muted">Загрузка пользователей...</p>
        ) : users.length === 0 ? (
          <p className="text-center text-text-muted">Пользователей пока нет</p>
        ) : (
          <div className="space-y-3">
            {users.map((user) => (
              <div
                key={user.id}
                className={cn(
                  "flex items-center justify-between rounded-xl border border-border/50 bg-surface p-4",
                  user.role === "admin" && "border-accent/30 bg-accent/5"
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-highlight">
                    <User className="h-4 w-4 text-text-muted" />
                  </div>
                  <div>
                    <p className="font-medium text-text">{user.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold",
                      user.role === "admin"
                        ? "bg-accent/10 text-accent"
                        : "border border-border/60 text-text-muted"
                    )}
                  >
                    {user.role === "admin" ? "Администратор" : "Пользователь"}
                  </span>
                  {user.id !== currentUser?.id && user.role !== "admin" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger/10"
                      onClick={() => handleDeleteUser(user.id, user.name)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};