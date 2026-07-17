export type LogLevel = 'info' | 'warn' | 'error';

export function log(level: LogLevel, entry: Record<string, unknown>): void {
  const output = JSON.stringify({ level, ...entry });
  if (level === 'error') {
    console.error(output);
    return;
  }
  if (level === 'warn') {
    console.warn(output);
    return;
  }
  console.log(output);
}
