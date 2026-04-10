import { useState } from "react";
import { User, LogOut, ChevronDown } from "lucide-react";
import { Button } from "../ui/Button";
import { useAuth } from "../../lib/auth/context";
import { showSuccessToast } from "../../lib/toastStyles";

export const UserMenu = () => {
  const { user, logout } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const handleLogout = () => {
    logout();
    showSuccessToast("Вы вышли из системы");
    setIsOpen(false);
  };

  if (!user) return null;

  return (
    <div className="relative">
      <Button
        variant="ghost"
        className="flex items-center gap-2 rounded-full border border-border/60 bg-surface-muted/30 px-4 py-2"
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/10 text-accent">
          <User className="h-4 w-4" />
        </div>
        <span className="hidden sm:block text-sm font-medium">{user.name}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </Button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute right-0 top-full z-20 mt-2 w-56 rounded-2xl border border-border/60 bg-surface p-4 shadow-lg">
            <div className="mb-3 pb-3 border-b border-border/40">
              <p className="text-sm font-medium">{user.name}</p>
            </div>
            <button
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-surface-muted transition-colors"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
              Выйти
            </button>
          </div>
        </>
      )}
    </div>
  );
};