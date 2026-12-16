export type Result<Value, Diagnostic> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] };

export function nonblank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isNavigationHref(href: unknown): href is string {
  const base = "https://graphiti.invalid/";
  if (typeof href !== "string" || !href.trim() || /[\u0000-\u001f\u007f]/.test(href) ||
      !URL.canParse(href, base)) return false;
  const { protocol } = new URL(href, base);
  return protocol === "http:" || protocol === "https:";
}
