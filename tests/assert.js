// Tiny assertions so the tests need no downloads.
export function assert(value, message = "expected a truthy value") {
  if (!value) throw new Error(message);
}

export function assertEquals(actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`not equal\n  actual:   ${a}\n  expected: ${e}`);
}
