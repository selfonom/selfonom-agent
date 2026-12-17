type DateInput = Date | string | number;

const utcDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  dateStyle: "medium",
  timeStyle: "short",
  hourCycle: "h23",
});

const utcDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  dateStyle: "medium",
});

function parseDate(value: DateInput | null | undefined, emptyLabel: string): Date | string {
  if (value === null || value === undefined || value === "") return emptyLabel;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date;
}

export function formatUtcDateTime(value: DateInput | null | undefined, emptyLabel = "Not available"): string {
  const parsed = parseDate(value, emptyLabel);
  return typeof parsed === "string" ? parsed : `${utcDateTimeFormatter.format(parsed)} UTC`;
}

export function formatUtcDate(value: DateInput | null | undefined, emptyLabel = "Not available"): string {
  const parsed = parseDate(value, emptyLabel);
  return typeof parsed === "string" ? parsed : `${utcDateFormatter.format(parsed)} UTC`;
}
