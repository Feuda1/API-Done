import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search, Sparkles, Wallet, Wallet2 } from "lucide-react";
import { useActiveApiKey } from "../api-keys/hooks";
import { useOrganizationStore } from "../../state/organization";
import {
  createIikoClient,
  type CustomerInfoRequest,
  type CustomerInfoResponse,
  type LoyaltyProgram,
  type DeliveryOrder,
} from "../../lib/iiko/client";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Textarea } from "../../components/ui/Textarea";
import { showErrorToast, showSuccessToast } from "../../lib/toastStyles";
import { useLoyaltyProgramsQuery } from "./hooks";

const prettyDate = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const emptyGuestForm = {
  id: "",
  name: "",
  phone: "",
  email: "",
  birthday: "",
  cardNumber: "",
};

const TRANSACTION_TYPE_LABELS: Record<string, string> = {
  RefillWalletFromOrder: "Пополнение кошелька из заказа",
  ChargeoffWalletFromOrder: "Списание кошелька из заказа",
  RefillWallet: "Пополнение кошелька",
  ChargeoffWallet: "Списание кошелька",
  HoldMoney: "Холд средств",
  CancelHoldMoney: "Отмена холда",
  CloseOrder: "Закрытие заказа",
  DiscountSum: "Скидка",
  SetGuestCategory: "Смена категории гостя",
  "Close Order": "Закрытие заказа",
  "Discount Sum": "Скидка",
  "Set Guest Category": "Смена категории гостя",
  RefillWalletFromApi: "Пополнение кошелька через API",
  WithdrawWalletFromApi: "Списание кошелька через API",
  "Refill Wallet From Api": "Пополнение кошелька через API",
  "Withdraw Wallet From Api": "Списание кошелька через API",
};

const formatTransactionTypeName = (raw?: string) => {
  if (!raw) return "Операция";
  if (TRANSACTION_TYPE_LABELS[raw]) return TRANSACTION_TYPE_LABELS[raw];
  // fallback: разбиваем CamelCase на слова
  return raw.replace(/([A-Z])/g, " $1").trim();
};

export const IikoCardPanel = () => {
  const activeKey = useActiveApiKey();
  const { selectedOrganizationId } = useOrganizationStore();
  const apiLogin = activeKey?.apiLogin;
  const organizationId = selectedOrganizationId ?? "";
  const client = useMemo(() => (apiLogin ? createIikoClient(apiLogin) : null), [apiLogin]);

  const { data: programs = [], refetch: refetchPrograms, isFetching: programsLoading } = useLoyaltyProgramsQuery(
    apiLogin,
    organizationId,
  );

  const [searchValue, setSearchValue] = useState("");
  const [guest, setGuest] = useState<CustomerInfoResponse | null>(null);
  const [guestForm, setGuestForm] = useState(emptyGuestForm);
  const [walletId, setWalletId] = useState("");
  const [walletAmount, setWalletAmount] = useState("");
  const [programId, setProgramId] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [txFrom, setTxFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 6);
    return date.toISOString().split("T")[0];
  });
  const [txTo, setTxTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [transactions, setTransactions] = useState<
    { id?: string; date?: string; sum?: number; typeName?: string; program?: string; balanceAfter?: number | null }[]
  >([]);
  const [orderFrom, setOrderFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 6);
    return date.toISOString().split("T")[0];
  });
  const [orderTo, setOrderTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [ordersSource, setOrdersSource] = useState<"personal" | "all">("personal");

  const hasGuest = Boolean(guest?.id);
  const addDays = (date: string, days: number) => {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return date;
    d.setDate(d.getDate() + days);
    return d.toISOString().split("T")[0];
  };

  const selectedProgram = useMemo(() => programs.find((p) => (p.id ?? "") === programId), [programId, programs]);
  const selectedProgramBalance =
    guest?.walletBalances?.find((wallet) => wallet.id && wallet.id === selectedProgram?.walletId)?.balance ?? null;

  useEffect(() => {
    if (!guest) {
      setGuestForm(emptyGuestForm);
      setWalletId("");
      return;
    }
    setGuestForm({
      id: guest.id ?? "",
      name: guest.name ?? "",
      phone: guest.phone ?? "",
      email: guest.email ?? "",
      birthday: guest.birthday ?? "",
      cardNumber: guest.cards?.[0]?.number ?? "",
    });
    setWalletId(guest.walletBalances?.[0]?.id ?? "");
  }, [guest]);

  const ensureReady = () => {
    if (!apiLogin) {
      showErrorToast("Выберите API ключ");
      return false;
    }
    if (!organizationId) {
      showErrorToast("Выберите организацию слева");
      return false;
    }
    if (!client) {
      showErrorToast("Клиент iiko не инициализирован");
      return false;
    }
    return true;
  };

  const runSafe = async (action: () => Promise<void>) => {
    if (!ensureReady()) return;
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      showErrorToast("Запрос не удался", error instanceof Error ? error.message : undefined);
    } finally {
      setIsBusy(false);
    }
  };

  const detectSearchPayload = (value: string): CustomerInfoRequest | null => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const looksLikeEmail = trimmed.includes("@");
    const looksLikeUuid = /^[0-9a-fA-F-]{24,36}$/.test(trimmed);
    const numeric = /^[+\d\s()-]+$/.test(trimmed);
    if (looksLikeEmail) return { organizationId, type: "email", email: trimmed };
    if (looksLikeUuid) return { organizationId, type: "id", id: trimmed };
    if (numeric) return { organizationId, type: "phone", phone: trimmed };
    return { organizationId, type: "cardNumber", cardNumber: trimmed };
  };

  const handleSearch = async () => {
    await runSafe(async () => {
      if (!client) return;
      const payload = detectSearchPayload(searchValue);
      if (!payload) {
        showErrorToast("Введите телефон/email/ID/номер карты");
        return;
      }
      const found = await client.getCustomerInfo(payload);
      setGuest(found);
      showSuccessToast("Гость получен");
    });
  };

  const handleNewGuest = () => {
    setGuest(null);
    setGuestForm(emptyGuestForm);
    setWalletId("");
    setWalletAmount("");
    setProgramId("");
  };

  const handleSaveGuest = async () => {
    await runSafe(async () => {
      if (!client) return;
      const normalizeBirthday = (value?: string) => {
        if (!value) return undefined;
        // если ввели только дату (yyyy-mm-dd), добавляем время
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return `${value} 00:00:00.000`;
        }
        // если уже есть дата и время через T, конвертируем в пробел
        if (value.includes("T")) {
          const [date, time] = value.split("T");
          return `${date} ${time}:00.000`;
        }
        return value;
      };

      const payload = {
        organizationId,
        id: guestForm.id || undefined,
        phone: guestForm.phone || undefined,
        name: guestForm.name || undefined,
        email: guestForm.email || undefined,
        birthday: normalizeBirthday(guestForm.birthday),
        cardNumber: guestForm.cardNumber || undefined,
      };
      const saved = await client.createOrUpdateCustomer(payload);
      setGuest(saved);
      showSuccessToast(hasGuest ? "Гость сохранен" : "Гость создан");
    });
  };

  const handleBalance = async (mode: "topup" | "chargeoff") => {
    await runSafe(async () => {
      if (!client || !guest) return;
      if (!walletId || !walletAmount) {
        showErrorToast("Выберите счет и сумму");
        return;
      }
      const payload = {
        organizationId,
        customerId: guest.id!,
        walletId,
        sum: Number(walletAmount),
      };
      if (mode === "topup") {
        await client.topupWallet(payload);
        showSuccessToast("Баланс пополнен");
      } else {
        await client.chargeoffWallet(payload);
        showSuccessToast("Баланс списан");
      }
      const refreshed = await client.getCustomerInfo({ organizationId, type: "id", id: guest.id! });
      setGuest(refreshed);
    });
  };

  const loadTransactions = async () => {
    await runSafe(async () => {
      if (!client || !guest) return;
      const from = txFrom ? `${txFrom} 00:00:00.000` : undefined;
      const to = txTo ? `${txTo} 23:59:59.999` : undefined;
      if (!from || !to) {
        showErrorToast("Укажите период");
        return;
      }
      const rows = await client.listTransactionsByPeriod({
        organizationId,
        customerId: guest.id!,
        dateFrom: from,
        dateTo: to,
        pageNumber: 0,
        pageSize: 200,
      });
      const sorted = [...rows].sort((a, b) => {
        const aDate = a.whenCreated ? new Date(a.whenCreated).getTime() : 0;
        const bDate = b.whenCreated ? new Date(b.whenCreated).getTime() : 0;
        return aDate - bDate; // старые сверху, новые ниже по времени
      });
      setTransactions(
        sorted.map((row) => ({
          id: row.id,
          date: row.whenCreated,
          sum: row.sum,
          typeName: row.typeName ?? String(row.type ?? ""),
          program: row.programId,
          walletId: row.walletId,
          balanceAfter: row.balanceAfter ?? row.balanceBefore ?? null,
        })),
      );
    });
  };

  const totals = useMemo(() => {
    let topup = 0;
    let chargeoff = 0;
    transactions.forEach((tx) => {
      if ((tx.sum ?? 0) >= 0) topup += tx.sum ?? 0;
      else chargeoff += Math.abs(tx.sum ?? 0);
    });
    return { topup, chargeoff };
  }, [transactions]);

  const getProgramLabel = (programId?: string | null, walletId?: string | null) => {
    const byProgram = programId ? programs.find((p) => p.id === programId) : undefined;
    const byWallet = walletId ? programs.find((p) => p.walletId === walletId) : undefined;
    const program = byProgram ?? byWallet;
    if (program) return program.name ?? program.id ?? "Программа";
    if (programId) return programId;
    if (walletId) return `Кошелек ${walletId}`;
    return "—";
  };

  const loadOrders = async () => {
    await runSafe(async () => {
      if (!client || !guest) return;
      const from = orderFrom ? `${orderFrom} 00:00:00.000` : undefined;
      const to = orderTo ? `${orderTo} 23:59:59.999` : undefined;
      if (!from || !to) {
        showErrorToast("Укажите период заказов");
        return;
      }
      const daysDiff = Math.abs(new Date(orderTo).getTime() - new Date(orderFrom).getTime()) / (1000 * 60 * 60 * 24);
      if (daysDiff > 3) {
        showErrorToast("Слишком большой период, сузьте до 3 дней");
        return;
      }
      const all = await client.listDeliveriesByDateRange({
        organizationId,
        from,
        to,
      });
      const normalizedPhone = (value?: string | null) => value?.replace(/\D/g, "") ?? "";
      const filtered = all.filter((order) => {
        if (guest.id && order.customer?.id && order.customer.id === guest.id) return true;
        if (guest.phone && order.phone && normalizedPhone(guest.phone) === normalizedPhone(order.phone)) return true;
        return false;
      });
      if (filtered.length) {
        setOrders(filtered);
        setOrdersSource("personal");
      } else {
        setOrders(all);
        setOrdersSource("all");
      }
    });
  };

  const handleProgramAdd = async () => {
    await runSafe(async () => {
      if (!client || !guest) return;
      if (!programId) {
        showErrorToast("Выберите программу");
        return;
      }
      await client.addCustomerToProgram({ organizationId, customerId: guest.id!, programId });
      const refreshed = await client.getCustomerInfo({ organizationId, type: "id", id: guest.id! });
      setGuest(refreshed);
      showSuccessToast("Добавлен в программу и обновлен баланс");
    });
  };

  const renderProgramOption = (program: LoyaltyProgram) => {
    const label = program.name ?? program.id ?? "Программа";
    const wallet = program.walletId ? ` · wallet ${program.walletId}` : "";
    return `${label}${wallet}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
        <span className="inline-flex items-center gap-2 rounded-full bg-surface-highlight/60 px-3 py-1">
          <Sparkles className="h-4 w-4 text-accent" />
          iikoCard
        </span>
        <span className="rounded-full bg-surface-highlight/50 px-3 py-1">API: {activeKey?.name ?? "не выбран"}</span>
        <span className="rounded-full bg-surface-highlight/50 px-3 py-1">
          Организация: {organizationId || "не выбрана"}
        </span>
      </div>

      <Card className="space-y-3">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Поиск гостя</p>
            <h3 className="text-lg font-semibold text-text">Найти по телефону, email, ID или карте</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleNewGuest} className="inline-flex items-center gap-2">
              Очистить
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={handleSearch} disabled={isBusy} className="inline-flex items-center gap-2">
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>Найти</span>
            </Button>
          </div>
        </header>
        <Input
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          placeholder="Телефон, email, ID или номер карты"
        />
      </Card>

      <div className={`grid gap-4 ${hasGuest ? "md:grid-cols-2" : "md:grid-cols-1"}`}>
        <Card className="space-y-3">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Гость</p>
              <h3 className="text-lg font-semibold text-text">Данные</h3>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSaveGuest}
              disabled={isBusy}
              className="inline-flex items-center gap-2"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              <span>{hasGuest ? "Сохранить" : "Создать"}</span>
            </Button>
          </header>

          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input label="Имя" value={guestForm.name} onChange={(e) => setGuestForm({ ...guestForm, name: e.target.value })} />
              <Input
                label="Телефон"
                value={guestForm.phone}
                onChange={(e) => setGuestForm({ ...guestForm, phone: e.target.value })}
                placeholder="+7..."
              />
              <Input
                label="Email"
                value={guestForm.email}
                onChange={(e) => setGuestForm({ ...guestForm, email: e.target.value })}
                placeholder="mail@example.com"
              />
              <Input
                label="Дата рождения"
                value={guestForm.birthday}
                type="date"
                onChange={(e) => setGuestForm({ ...guestForm, birthday: e.target.value })}
                placeholder="Выберите дату"
              />
              <Input
                label="Номер карты"
                value={guestForm.cardNumber}
                onChange={(e) => setGuestForm({ ...guestForm, cardNumber: e.target.value })}
                placeholder="0000"
              />
              <Textarea
                readOnly
                rows={4}
                className="font-mono text-xs"
                label="Кратко"
                value={`ID: ${guest?.id ?? "—"}\nРегистрация: ${prettyDate(guest?.whenRegistered)}\nПоследний заказ: ${prettyDate(guest?.lastProcessedOrderDate)}`}
              />
            </div>

            <div className="space-y-3 rounded-2xl border border-border/60 bg-surface-highlight/20 p-3">
              <header className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Программы</p>
                  <h4 className="text-base font-semibold text-text">Добавление гостя</h4>
                </div>
                <div className="flex items-center gap-2">
                  {selectedProgram && (
                    <span className="rounded-full bg-surface px-3 py-1 text-xs text-text">
                      Баланс по программе: {selectedProgramBalance ?? "—"}
                    </span>
                  )}
                  <Button type="button" variant="ghost" size="sm" onClick={() => refetchPrograms()} disabled={programsLoading}>
                    {programsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  </Button>
                </div>
              </header>
              <div className="grid gap-2 md:grid-cols-[2fr_1fr]">
                <select
                  className="rounded-xl border border-border/60 bg-surface px-3 py-2 text-sm outline-none"
                  value={programId}
                  onChange={(e) => setProgramId(e.target.value)}
                  disabled={!hasGuest}
                >
                  <option value="">Выберите программу</option>
                  {programs.map((program) => (
                    <option key={program.id ?? program.name} value={program.id ?? ""}>
                      {renderProgramOption(program)}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="primary" onClick={handleProgramAdd} disabled={!hasGuest || !programId}>
                  Добавить гостя
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {programs.map((program) => (
                  <div key={program.id ?? program.name} className="rounded-xl border border-border/60 bg-surface px-2 py-2 text-sm">
                    <p className="font-semibold text-text">{program.name ?? program.id}</p>
                    <p className="text-xs text-text-muted">{program.description ?? "Без описания"}</p>
                    <p className="text-xs text-text-muted">Кошелек: {program.walletId ?? "—"}</p>
                    <p className="text-xs text-text-muted">Активна: {program.isActive ? "да" : "нет"}</p>
                  </div>
                ))}
                {programs.length === 0 && <p className="text-sm text-text-muted">Нет программ или нет прав.</p>}
              </div>
            </div>
          </div>
        </Card>

        {hasGuest && (
          <Card className="space-y-3">
            <header className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Баланс</p>
                <h3 className="text-lg font-semibold text-text">Пополнить / Списать</h3>
              </div>
            </header>
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Счета гостя</p>
              <div className="flex flex-col gap-1">
                {guest?.walletBalances?.map((wallet) => {
                  const active = wallet.id === walletId;
                  return (
                    <button
                      key={wallet.id}
                      type="button"
                      onClick={() => setWalletId(wallet.id ?? "")}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-1.5 text-left text-sm transition ${
                        active ? "border-accent bg-accent/10 text-text" : "border-border/60 bg-surface/80"
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-text">{wallet.name ?? wallet.id ?? "Счет"}</p>
                        <p className="text-[11px] text-text-muted">Тип: {wallet.type ?? "—"}</p>
                      </div>
                      <p className="text-sm font-semibold text-text">{wallet.balance ?? 0}</p>
                    </button>
                  );
                })}
                {(!guest || !guest.walletBalances || guest.walletBalances.length === 0) && (
                  <p className="text-sm text-text-muted">Счета не вернулись от iiko</p>
                )}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[160px] flex-1">
                  <Input value={walletAmount} onChange={(e) => setWalletAmount(e.target.value)} placeholder="Сумма" />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleBalance("topup")}
                    disabled={isBusy}
                    className="inline-flex items-center gap-2"
                  >
                    <Wallet className="h-4 w-4" />
                    <span>Пополнить</span>
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleBalance("chargeoff")}
                    disabled={isBusy}
                    className="inline-flex items-center gap-2"
                  >
                    <Wallet2 className="h-4 w-4" />
                    <span>Списать</span>
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        {hasGuest && (
          <Card className="space-y-3">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Отчет</p>
                <h3 className="text-lg font-semibold text-text">Операции по гостю</h3>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-sm text-text-muted">
                  <span>С</span>
                  <Input type="date" value={txFrom} onChange={(e) => setTxFrom(e.target.value)} className="h-9 w-auto px-3 text-sm" />
                </div>
                <div className="flex items-center gap-2 text-sm text-text-muted">
                  <span>По</span>
                  <Input type="date" value={txTo} onChange={(e) => setTxTo(e.target.value)} className="h-9 w-auto px-3 text-sm" />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={loadTransactions}
                  disabled={isBusy}
                  className="inline-flex items-center gap-2"
                >
                  {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  <span>Обновить</span>
                </Button>
              </div>
            </header>

            <div className="flex flex-wrap gap-3 text-sm text-text">
              <span className="rounded-full bg-surface px-3 py-1">Пополнено: {totals.topup.toFixed(2)}</span>
              <span className="rounded-full bg-surface px-3 py-1">Списано: {totals.chargeoff.toFixed(2)}</span>
              <span className="rounded-full bg-surface px-3 py-1">Операций: {transactions.length}</span>
            </div>

              <div className="grid gap-2">
              {transactions.map((tx) => {
                const programLabel = getProgramLabel(tx.program, tx.walletId);
                const value = tx.sum ?? 0;
                const amountLabel = value === 0 ? "Без изменения бонусов" : `${value > 0 ? "+" : "-"}${Math.abs(value)} бонусов`;
                const balanceLabel = tx.balanceAfter != null ? `${tx.balanceAfter} бонусов` : "—";
                const sumClass =
                  value === 0 ? "font-semibold text-text-muted" : value < 0 ? "font-semibold text-red-300" : "font-semibold text-green-300";
                return (
                  <div
                    key={tx.id ?? `${tx.date}-${tx.sum}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface/80 px-3 py-2 text-sm"
                  >
                    <div className="space-y-1">
                      <p className="font-semibold text-text">{formatTransactionTypeName(tx.typeName)}</p>
                      <p className="text-xs text-text-muted">{tx.date ?? "—"}</p>
                      <p className="text-xs text-text-muted">Программа: {programLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className={sumClass}>{amountLabel}</p>
                      <p className="text-xs text-text-muted">Баланс после: {balanceLabel}</p>
                    </div>
                  </div>
                );
              })}
              {transactions.length === 0 && <p className="text-sm text-text-muted">Нет операций за выбранный период</p>}
            </div>
          </Card>
        )}

        {hasGuest && (
          <Card className="space-y-3">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-text-muted">Заказы</p>
                <h3 className="text-lg font-semibold text-text">История заказов гостя</h3>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 text-sm text-text-muted">
                  <span>С</span>
                  <Input
                    type="date"
                    value={orderFrom}
                    onChange={(e) => {
                      const next = e.target.value;
                      setOrderFrom(next);
                      if (next) {
                        const maxTo = addDays(next, 2);
                        setOrderTo((prev) => {
                          if (!prev) return next;
                          if (new Date(prev) < new Date(next)) return next;
                          if (new Date(prev) > new Date(maxTo)) return maxTo;
                          return prev;
                        });
                      }
                    }}
                    className="h-9 w-auto px-3 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2 text-sm text-text-muted">
                  <span>По</span>
                  <Input
                    type="date"
                    value={orderTo}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (orderFrom) {
                        const maxTo = addDays(orderFrom, 2);
                        setOrderTo(new Date(next) > new Date(maxTo) ? maxTo : next);
                      } else {
                        setOrderTo(next);
                      }
                    }}
                    className="h-9 w-auto px-3 text-sm"
                    min={orderFrom || undefined}
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={loadOrders}
                  disabled={isBusy}
                  className="inline-flex items-center gap-2"
                >
                  {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  <span>Обновить</span>
                </Button>
              </div>
            </header>

            <div className="text-sm text-text-muted">
              Найдено заказов: {orders.length} {ordersSource === "all" ? "(показаны все за период, совпадений по гостю нет)" : ""}
            </div>

            <div className="grid gap-2">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface/80 px-3 py-2 text-sm"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-text">№ {order.number ?? order.id}</p>
                    <p className="text-xs text-text-muted">ID: {order.id}</p>
                    <p className="text-xs text-text-muted">
                      Дата: {order.whenCreated ?? "—"} · Статус: {order.status}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-text">{order.sum ?? 0}</p>
                    <p className="text-xs text-text-muted">Terminal: {order.terminalGroupId ?? "—"}</p>
                  </div>
                </div>
              ))}
              {orders.length === 0 && <p className="text-sm text-text-muted">Нет заказов за выбранный период</p>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};
