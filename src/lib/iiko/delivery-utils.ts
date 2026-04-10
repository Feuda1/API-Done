import type { DeliveryStatus, DeliveryStatusForUpdate } from "./client";

export const deliveryStatusOrder: DeliveryStatus[] = [
  "Unconfirmed",
  "WaitCooking",
  "ReadyForCooking",
  "CookingStarted",
  "CookingCompleted",
  "Waiting",
  "OnWay",
  "Delivered",
  "Closed",
  "Cancelled",
];

export const deliveryStatusesForUpdate: DeliveryStatusForUpdate[] = ["Waiting", "OnWay", "Delivered"];

export const deliveryStatusLabels: Record<DeliveryStatus, string> = {
  Unconfirmed: "Не подтверждён",
  WaitCooking: "Ожидает готовки",
  ReadyForCooking: "Готов к готовке",
  CookingStarted: "Готовится",
  CookingCompleted: "Приготовлен",
  Waiting: "Ожидает выдачи",
  OnWay: "В пути",
  Delivered: "Доставлен",
  Closed: "Закрыт",
  Cancelled: "Отменён",
};

export const toDateTimeLocalInput = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
};

export const toApiDateTime = (value?: string) => {
  if (!value) return undefined;
  const [datePart, timePart] = value.split("T");
  if (!datePart || !timePart) return undefined;
  const [hour = "00", minute = "00"] = timePart.split(":");
  return `${datePart} ${hour}:${minute}:00.000`;
};

export const formatDateToApi = (date: Date) => {
  const pad = (value: number, length = 2) => String(value).padStart(length, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
};

export const parseIikoDate = (value?: string) => {
  if (!value) return null;
  const normalized = value.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date;
};

export const formatIikoDateTime = (value?: string) => {
  if (!value) return "—";
  const parsed = parseIikoDate(value.replace("T", " "));
  if (!parsed) return "—";
  return parsed.toLocaleString("ru-RU");
};
