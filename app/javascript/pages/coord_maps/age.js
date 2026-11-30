// How long ago something happened, in as few characters as still reads well
export default function describeAge(seconds) {
  if (seconds === null) {
    return "set at some point";
  }
  if (seconds < 10) {
    return "just now";
  }
  if (seconds < 90) {
    return `${Math.round(seconds)}s ago`;
  }
  if (seconds < 5400) {
    return `${Math.round(seconds / 60)}m ago`;
  }
  if (seconds < 172800) {
    return `${Math.round(seconds / 3600)}h ago`;
  }

  return `${Math.round(seconds / 86400)}d ago`;
}
