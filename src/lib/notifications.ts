let lastRateLimitToast = 0;
const RATE_LIMIT_COOLDOWN_MS = 4000;

export const notifyRateLimitExceeded = () => {
  const now = Date.now();
  if (now - lastRateLimitToast < RATE_LIMIT_COOLDOWN_MS) {
    return;
  }
  lastRateLimitToast = now;
  // Уведомление отображается непосредственно в UI организации, поэтому здесь ничего не делаем.
};
