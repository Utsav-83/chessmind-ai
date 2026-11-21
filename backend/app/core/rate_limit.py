import time
from collections import defaultdict
from threading import Lock


class InMemoryRateLimiter:
    """Simple in-memory rate limiter for login attempts."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 300):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, list] = defaultdict(list)
        self._lock = Lock()

    def is_allowed(self, key: str) -> tuple[bool, int]:
        """
        Check if request is allowed.
        Returns (allowed, remaining_attempts).
        """
        now = time.time()
        with self._lock:
            # Clean old attempts
            cutoff = now - self.window_seconds
            self._attempts[key] = [t for t in self._attempts[key] if t > cutoff]

            if len(self._attempts[key]) >= self.max_attempts:
                return False, 0

            self._attempts[key].append(now)
            remaining = self.max_attempts - len(self._attempts[key])
            return True, remaining

    def record_failure(self, key: str) -> None:
        """Record a failed attempt (already done in is_allowed, but kept for clarity)."""
        pass

    def reset(self, key: str) -> None:
        """Reset attempts for a key (e.g., on successful login)."""
        with self._lock:
            self._attempts[key] = []


# Global rate limiter instance
login_rate_limiter = InMemoryRateLimiter(max_attempts=5, window_seconds=300)
