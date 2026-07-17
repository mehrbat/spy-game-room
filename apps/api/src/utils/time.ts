export function nowIso(): string {
  return new Date().toISOString();
}

export function addHours(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 60 * 60 * 1000).toISOString();
}

export function addSeconds(iso: string, seconds: number): string {
  return new Date(Date.parse(iso) + seconds * 1000).toISOString();
}

export function minIso(...values: string[]): string {
  return values.reduce((current, value) =>
    Date.parse(value) < Date.parse(current) ? value : current,
  );
}
