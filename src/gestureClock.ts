// The socket has already translated the authoritative timestamp to local time.
export function gestureSeconds(start: number | undefined, speed = 1, now = Date.now()) {
  return Math.max(0, now - (start ?? now)) * speed / 1000;
}
