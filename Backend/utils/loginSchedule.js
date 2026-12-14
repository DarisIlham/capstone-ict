export function readWorkingHoursConfig() {
  return {
    tz: process.env.LOGIN_APPROVAL_TZ || "Asia/Jakarta",
    startHour: Number(process.env.LOGIN_APPROVAL_START_HOUR ?? 7),
    startMinute: Number(process.env.LOGIN_APPROVAL_START_MINUTE ?? 30),
    endHour: Number(process.env.LOGIN_APPROVAL_END_HOUR ?? 16),
    endMinute: Number(process.env.LOGIN_APPROVAL_END_MINUTE ?? 30),
  };
}

export function getLocalDateTime(date, tz = "Asia/Jakarta") {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hourCycle: "h23",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return {
      weekday: values.weekday,
      year: Number(values.year),
      month: Number(values.month),
      day: Number(values.day),
      hour: Number(values.hour),
      minute: Number(values.minute),
      second: Number(values.second),
    };
  } catch {
    return null;
  }
}

export function isOutsideWorkingHours(date = new Date(), config = readWorkingHoursConfig()) {
  const local = getLocalDateTime(date, config.tz);
  if (!local || local.weekday === "Sat" || local.weekday === "Sun") return true;

  const { startHour, startMinute, endHour, endMinute } = config;
  if (
    ![startHour, startMinute, endHour, endMinute].every(Number.isInteger) ||
    startHour < 0 || startHour > 23 ||
    endHour < 0 || endHour > 23 ||
    startMinute < 0 || startMinute > 59 ||
    endMinute < 0 || endMinute > 59
  ) {
    return true;
  }

  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  if (start === end) return true;

  const current = local.hour * 60 + local.minute;
  if (start > end) return current >= end && current < start;
  return current < start || current >= end;
}

function localDateTimeToEpoch(local, hour, minute, tz) {
  const targetLocalMs = Date.UTC(local.year, local.month - 1, local.day, hour, minute);
  let epochMs = targetLocalMs;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const atGuess = getLocalDateTime(new Date(epochMs), tz);
    if (!atGuess) return targetLocalMs;
    const representedAsUtc = Date.UTC(
      atGuess.year,
      atGuess.month - 1,
      atGuess.day,
      atGuess.hour,
      atGuess.minute,
      atGuess.second
    );
    const offsetMs = representedAsUtc - Math.floor(epochMs / 1000) * 1000;
    epochMs = targetLocalMs - offsetMs;
  }

  return epochMs;
}

export function getSessionExpirationMs(date, rememberMe, config = readWorkingHoursConfig()) {
  const issuedAt = date.getTime();
  if (!rememberMe) return issuedAt + 4 * 60 * 60 * 1000;
  if (isOutsideWorkingHours(date, config)) return issuedAt + 8 * 60 * 60 * 1000;

  const local = getLocalDateTime(date, config.tz);
  if (!local) return issuedAt + 8 * 60 * 60 * 1000;
  return localDateTimeToEpoch(local, config.endHour, config.endMinute, config.tz);
}