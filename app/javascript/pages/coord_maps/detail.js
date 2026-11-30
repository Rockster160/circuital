// Whatever a sender thought worth saying, made readable.
//
// Nothing here knows what any of it means - not what a level is, nor what
// counts as a lot of experience. A number is a number and a flag reads as yes
// or no, and that is the whole of it.
export function detailValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }
  if (typeof value === "number") {
    return String(Number.isInteger(value) ? value : Number(value.toFixed(2)));
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

// In the order they were sent, which is the sender's own idea of what matters
export function detailPairs(details) {
  return Object.entries(details || {})
    .map(([key, value]) => [key, detailValue(value)])
    .filter(([, text]) => text !== null);
}
