/** What a value looks like after JSON: Decimal and Date become strings. */
export type Plain<T> = T extends string | number | boolean | null | undefined
  ? T
  : T extends Date
    ? string
    : T extends { toFixed(...args: never[]): string }
      ? string
      : T extends (infer U)[]
        ? Plain<U>[]
        : T extends object
          ? { [K in keyof T]: Plain<T[K]> }
          : never;

/** Makes a service result safe to pass to a client component. */
export function toPlain<T>(value: T): Plain<T> {
  return JSON.parse(JSON.stringify(value)) as Plain<T>;
}
