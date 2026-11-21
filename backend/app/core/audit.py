import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_event import AuditEvent


async def audit_log(
    db: AsyncSession,
    event_type: str,
    entity_type: str,
    entity_id: uuid.UUID,
    metadata: dict[str, Any],
    user_id: uuid.UUID | None = None,
) -> None:
    """
    Log an audit event.
    Never stores passwords, tokens, or cookies in metadata.
    """
    # Sanitize metadata to remove sensitive fields
    safe_metadata = _sanitize_metadata(metadata)

    event = AuditEvent(
        user_id=user_id,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        metadata_json=safe_metadata,
        created_at=datetime.now(UTC),
    )
    db.add(event)
    await db.flush()


def _sanitize_metadata(metadata: dict[str, Any]) -> dict[str, Any]:
    """Remove sensitive fields from metadata."""
    sensitive_keys = {
        "password", "password_hash", "token", "access_token", "refresh_token",
        "cookie", "cookies", "session", "secret", "key", "api_key",
        "authorization", "auth", "credential", "credentials",
    }

    safe: dict[str, Any] = {}
    for key, value in metadata.items():
        if key.lower() in sensitive_keys:
            safe[key] = "[REDACTED]"
        elif isinstance(value, dict):
            safe[key] = _sanitize_metadata(value)
        elif isinstance(value, list):
            safe[key] = [_sanitize_metadata(v) if isinstance(v, dict) else v for v in value]
        else:
            safe[key] = value
    return safe
