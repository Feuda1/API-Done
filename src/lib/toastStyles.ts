import { toast } from "sonner";

const baseToastClass =
  "rounded-3xl border border-border/60 bg-surface/90 p-4 text-left text-sm text-text shadow-xl backdrop-blur";

const withBase = (options?: { description?: string; duration?: number }) => ({
  duration: options?.duration ?? 3200,
  description: options?.description,
  className: baseToastClass,
});

export const showSuccessToast = (message: string, description?: string) =>
  toast.success(message, withBase({ description }));

export const showErrorToast = (message: string, description?: string) =>
  toast.error(message, withBase({ description, duration: 4500 }));

export const showInfoToast = (message: string, description?: string) =>
  toast(message, withBase({ description }));
