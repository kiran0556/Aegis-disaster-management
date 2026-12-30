"""
Shared operational services: Notifications, Audit Logging, Rate Limiting,
and location-history retention cleanup.
"""
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.operations import Notification, AuditLog
from app.models.mission import TeamLocationHistory
from app.services.realtime import ws_manager


class SlidingWindowRateLimiter:
    """Simple thread-safe sliding-window rate limiter per client key."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        q = self._hits[key]
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= self.max_requests:
            return False
        q.append(now)
        return True


public_report_limiter = SlidingWindowRateLimiter(
    max_requests=settings.public_report_rate_limit,
    window_seconds=settings.public_report_rate_window_sec,
)


def create_notification(
    db: Session,
    *,
    notification_type: str,
    title: str,
    message: str,
    recipient_id: Optional[int] = None,
    recipient_role: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    commit: bool = False,
) -> Notification:
    notif = Notification(
        recipient_id=recipient_id,
        recipient_role=recipient_role,
        notification_type=notification_type,
        title=title,
        message=message,
        entity_type=entity_type,
        entity_id=entity_id,
    )
    db.add(notif)
    if commit:
        db.commit()
        db.refresh(notif)
    else:
        db.flush()

    ws_manager.emit_staff(
        "notification",
        {
            "id": notif.id,
            "notification_type": notif.notification_type,
            "title": notif.title,
            "message": notif.message,
            "entity_type": notif.entity_type,
            "entity_id": notif.entity_id,
            "recipient_id": recipient_id,
            "recipient_role": recipient_role,
            "created_at": notif.created_at.isoformat() if notif.created_at else None,
        },
        roles=[recipient_role] if recipient_role else None,
        user_ids=[recipient_id] if recipient_id else None,
    )
    return notif


def record_audit(
    db: Session,
    *,
    user_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: str,
    details: Optional[dict] = None,
    commit: bool = False,
) -> AuditLog:
    entry = AuditLog(
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        details_json=details or {},
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    else:
        db.flush()
    return entry


def cleanup_old_location_history(db: Session) -> int:
    """Enforce configurable retention policy on historical GPS breadcrumbs."""
    cutoff = datetime.utcnow() - timedelta(days=settings.location_retention_days)
    deleted = (
        db.query(TeamLocationHistory)
        .filter(TeamLocationHistory.recorded_at < cutoff)
        .delete()
    )
    db.commit()
    return deleted
