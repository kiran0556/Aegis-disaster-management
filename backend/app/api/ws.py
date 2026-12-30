from typing import Optional
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from app.core.database import SessionLocal
from app.core.security import decode_token
from app.models.public_report import PublicDisasterReport
from app.models.user import User
from app.services.mission_service import verify_tracking_token
from app.services.realtime import ws_manager

router = APIRouter(prefix="/api/ws", tags=["Real-Time WebSockets"])


@router.websocket("/staff")
async def staff_websocket(websocket: WebSocket, token: str = Query(...)):
    """Authenticated WebSocket channel for Admin, Coordinator, Field, and Viewer staff."""
    db = SessionLocal()
    try:
        payload = decode_token(token)
        uid = payload.get("sub")
        user = db.query(User).filter(User.id == int(uid), User.is_active == True).first() if uid else None
        if not user:
            await websocket.close(code=1008)
            return
        user_id = user.id
        role = user.role.value
    except Exception:
        await websocket.close(code=1008)
        return
    finally:
        db.close()

    await ws_manager.connect_staff(websocket, user_id=user_id, role=role)
    try:
        await websocket.send_json({"event": "connected", "data": {"role": role}})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_staff(websocket)
    except Exception:
        ws_manager.disconnect_staff(websocket)


@router.websocket("/track/{report_id}")
async def tracker_websocket(websocket: WebSocket, report_id: str, token: Optional[str] = Query(None)):
    """Public WebSocket channel for live report tracking by Report ID or numeric ID."""
    ref = report_id.strip()
    canonical_report_id = ref
    db = SessionLocal()
    try:
        report = None
        if ref.isdigit():
            report = db.query(PublicDisasterReport).filter(PublicDisasterReport.id == int(ref)).first()
        if not report:
            report = (
                db.query(PublicDisasterReport)
                .filter(PublicDisasterReport.report_id.ilike(ref))
                .first()
            )
        if not report:
            await websocket.close(code=1008)
            return
        if token is not None and not verify_tracking_token(token.strip(), report.tracking_token_hash):
            await websocket.close(code=1008)
            return
        canonical_report_id = report.report_id
    except Exception:
        await websocket.close(code=1008)
        return
    finally:
        db.close()

    await ws_manager.connect_tracker(websocket, canonical_report_id)
    try:
        await websocket.send_json({"event": "connected", "data": {"report_id": canonical_report_id}})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_tracker(websocket, canonical_report_id)
    except Exception:
        ws_manager.disconnect_tracker(websocket, canonical_report_id)
