import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Plus } from "lucide-react";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/utils";
import { useApiKeySelectionStore } from "../../state/apiKeys";
import { useApiKeysQuery, useCreateApiKeyMutation } from "./hooks";

const schema = z.object({
  name: z.string().min(2, "Минимум 2 символа"),
  apiLogin: z.string().min(4, "Введите API ключ"),
});

type FormValues = z.infer<typeof schema>;

type AddKeyCardProps = {
  collapsible?: boolean;
};

export const AddKeyCard = ({ collapsible = false }: AddKeyCardProps) => {
  const { data: keys = [] } = useApiKeysQuery();
  const selectKey = useApiKeySelectionStore((state) => state.selectKey);
  const createMutation = useCreateApiKeyMutation();
  const { register, handleSubmit, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });
  const [expanded, setExpanded] = useState(!collapsible);

  const onSubmit = (values: FormValues) => {
    const exists = keys.some(
      (key) => key.apiLogin.trim() === values.apiLogin.trim() && key.name === values.name.trim(),
    );

    if (exists) {
      showErrorToast("Такой ключ уже существует");
      return;
    }

    createMutation.mutate(
      {
        name: values.name.trim(),
        apiLogin: values.apiLogin.trim(),
      },
      {
        onSuccess: (record) => {
          showSuccessToast("Ключ сохранён");
          selectKey(record.id);
          reset();
        },
        onError: (error: Error) => {
          showErrorToast("Не удалось сохранить ключ", error.message);
        },
      },
    );
  };

  const { errors, isSubmitting } = formState;

  return (
    <Card className="space-y-4 bg-surface-muted/40 p-5">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.3em] text-text-muted">Добавление</p>
          <h3 className="text-lg font-semibold">Новый API ключ</h3>
        </div>
        {collapsible && (
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs font-semibold uppercase tracking-[0.3em] text-text-muted transition hover:text-text"
            onClick={() => setExpanded((prev) => !prev)}
          >
            <Plus className="h-3 w-3" />
            {expanded ? "Скрыть" : "Добавить"}
            <ChevronDown className={cn("h-3 w-3 transition", expanded && "rotate-180")} />
          </button>
        )}
      </div>

      {expanded && (
        <form className="space-y-4 pt-2" onSubmit={handleSubmit(onSubmit)}>
          <div>
            <Input
              label="Название"
              placeholder="Например, Основной ресторан"
              {...register("name")}
              className="text-sm"
            />
            {errors.name && <p className="mt-1 text-xs text-danger">{errors.name.message}</p>}
          </div>
          <div>
            <Input
              label="API ключ"
              placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
              {...register("apiLogin")}
              className="text-sm"
            />
            {errors.apiLogin && <p className="mt-1 text-xs text-danger">{errors.apiLogin.message}</p>}
          </div>
          <Button type="submit" disabled={isSubmitting || createMutation.isPending} size="sm" className="w-full">
            Сохранить
          </Button>
        </form>
      )}
    </Card>
  );
};
