// Blink camel-cases returned columns. The rider models also read older snake_case records.
export function blinkRow<T>(record: unknown): T {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Blink returned an invalid database row')
  }
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase()),
      value,
    ]),
  ) as T
}
