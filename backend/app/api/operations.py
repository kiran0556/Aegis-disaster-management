from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.operations import AuditLog, Notification
from app.models.user import User, UserRole
from app.schemas.mission import AuditLogRead, NotificationRead

router = APIRouter(tags=["Operations: Notifications & Audit"])


@router.get("/api/notifications", response_model=List[NotificationRead])
def list_notifications(
    unread_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Notification).filter(
        or_(
            Notification.recipient_id == current_user.id,
            (Notification.recipient_id.is_(None) & (Notification.recipient_role == current_user.role.value)),
        )
    )
    if unread_only:
        q = q.filter(Notification.read_status == False)
    return [
        NotificationRead.model_validate(n)
        for n in q.order_by(Notification.created_at.desc()).limit(50).all()
    ]


@router.patch("/api/notifications/{notification_id}/read", response_model=NotificationRead)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    notif = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notif.recipient_id and notif.recipient_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Not authorized")
    notif.read_status = True
    db.commit()
    db.refresh(notif)
    return NotificationRead.model_validate(notif)


@router.patch("/api/notifications/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    db.query(Notification).filter(
        or_(
            Notification.recipient_id == current_user.id,
            (Notification.recipient_id.is_(None) & (Notification.recipient_role == current_user.role.value)),
        ),
        Notification.read_status == False,
    ).update({Notification.read_status: True}, synchronize_session=False)
    db.commit()
    return {"status": "ok"}


@router.get("/api/audit-logs", response_model=List[AuditLogRead])
def list_audit_logs(
    entity_type: Optional[str] = Query(None),
    entity_id: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    q = db.query(AuditLog)
    if entity_type:
        q = q.filter(AuditLog.entity_type == entity_type)
    if entity_id:
        q = q.filter(AuditLog.entity_id == entity_id)
    logs = q.order_by(AuditLog.timestamp.desc()).limit(limit).all()
    out = []
    for log in logs:
        item = AuditLogRead.model_validate(log)
        if log.user:
            item.username = log.user.username
        out.append(item)
    return out
