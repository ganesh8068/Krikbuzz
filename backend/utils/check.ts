export function check(
  ok: unknown,
  status = 400,
  message = "Invalid request",
): asserts ok {
  if (!ok) throw Object.assign(Error(message), { status });
}
