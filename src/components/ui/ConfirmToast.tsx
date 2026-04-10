import { type ReactNode } from "react";
import { toast } from "sonner";
import { ShieldAlert, Trash2, X } from "lucide-react";
import { Button } from "./Button";
import { cn } from "../../lib/utils";

type ConfirmToastOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  intent?: "danger" | "info";
  icon?: ReactNode;
  onConfirm: () => void;
};

const intentClasses: Record<NonNullable<ConfirmToastOptions["intent"]>, string> = {
  danger: "bg-danger/10 text-danger",
  info: "bg-accent/10 text-accent",
};

export const showConfirmToast = ({
  title,
  description,
  confirmLabel = "Подтвердить",
  cancelLabel = "Отмена",
  intent = "info",
  icon = <ShieldAlert className="h-5 w-5" />,
  onConfirm,
}: ConfirmToastOptions) => {
  const toastId = toast.custom(
    (t) => (
      <div className="w-[320px] rounded-3xl border border-border/60 bg-surface/90 p-5 text-left shadow-xl backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", intentClasses[intent])}>
              {icon}
            </span>
            <div className="space-y-1">
              <p className="text-base font-semibold text-text">{title}</p>
              {description && <p className="text-sm text-text-muted">{description}</p>}
            </div>
          </div>
          <button
            type="button"
            className="rounded-full border border-transparent p-1 text-text-muted transition hover:text-text"
            onClick={() => toast.dismiss(t)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5 flex gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="flex-1 border border-border"
            onClick={() => toast.dismiss(t)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            className={cn(intent === "danger" ? "bg-danger text-white hover:bg-danger/90" : "")}
            onClick={() => {
              toast.dismiss(t);
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    ),
    { duration: Infinity },
  );

  return toastId;
};

export const confirmApiKeyDeletion = (params: { name: string; onConfirm: () => void }) =>
  showConfirmToast({
    title: "Удалить API ключ?",
    description: `“${params.name}” будет удалён безвозвратно.`,
    confirmLabel: "Удалить",
    intent: "danger",
    icon: <Trash2 className="h-5 w-5" />,
    onConfirm: params.onConfirm,
  });
