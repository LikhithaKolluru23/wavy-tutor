/**
 * Structured JSON-line logger. Deliberately hand-rolled instead of pulling in pino/winston —
 * the brief asks us to be able to explain every dependency, and the only thing needed here is
 * "print a JSON object per line, one function for info, one for error."
 *
 * Student message content is never logged in full — only a short truncated preview — since
 * the brief requires not logging unnecessary student content.
 */
export function truncate(text: string, max = 60): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function write(level: "info" | "warn" | "error", event: string, data: Record<string, unknown>): void {
  const line = {
    level,
    event,
    time: new Date().toISOString(),
    ...data,
  };
  const serialized = JSON.stringify(line);
  if (level === "error") {
    console.error(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  info: (event: string, data: Record<string, unknown> = {}) => write("info", event, data),
  warn: (event: string, data: Record<string, unknown> = {}) => write("warn", event, data),
  error: (event: string, data: Record<string, unknown> = {}) => write("error", event, data),
};
