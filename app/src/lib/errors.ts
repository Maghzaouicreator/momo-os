// Errors in their words: what went wrong and what to do, never a database message.
// Messages Momo OS writes on purpose ("Paste the message you sent") pass through.

export function friendlyError(e: unknown, fallback: string): string {
  const message = e instanceof Error ? e.message : "";
  if (!message) return fallback;
  if (/failed to fetch|networkerror|load failed|network request|timed? ?out/i.test(message)) {
    return "No connection right now. Try again in a moment.";
  }
  if (/jwt|refresh token|not authenticated|permission denied|row-level security/i.test(message)) {
    return "Your session expired. Close Momo OS and open it again.";
  }
  if (/violates|duplicate key|PGRST|syntax error|relation |column |does not exist|invalid input|null value/i.test(message)) {
    return `${fallback}. Try again, or mention it at your check-in.`;
  }
  return message.length > 140 ? fallback : message;
}
