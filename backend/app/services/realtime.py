"""
WebSocket Connection Manager for real-time updates across staff dashboards
and authorized public report trackers.
"""
import asyncio
import logging
from typing import Dict, List, Optional, Tuple
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self) -> None:
        # Each entry: (WebSocket, user_id, role)
        self.staff_connections: List[Tuple[WebSocket, int, str]] = []
        # report_id -> List[WebSocket]
        self.track_connections: Dict[str, List[WebSocket]] = {}
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self.loop = loop

    async def connect_staff(self, websocket: WebSocket, user_id: int, role: str) -> None:
        await websocket.accept()
        self.loop = asyncio.get_running_loop()
        self.staff_connections.append((websocket, user_id, role))

    def disconnect_staff(self, websocket: WebSocket) -> None:
        self.staff_connections = [
            item for item in self.staff_connections if item[0] is not websocket
        ]

    async def connect_tracker(self, websocket: WebSocket, report_id: str) -> None:
        await websocket.accept()
        self.loop = asyncio.get_running_loop()
        self.track_connections.setdefault(report_id, []).append(websocket)

    def disconnect_tracker(self, websocket: WebSocket, report_id: str) -> None:
        conns = self.track_connections.get(report_id, [])
        self.track_connections[report_id] = [c for c in conns if c is not websocket]
        if not self.track_connections[report_id]:
            self.track_connections.pop(report_id, None)

    async def _send_to_staff(
        self,
        payload: dict,
        roles: Optional[List[str]] = None,
        user_ids: Optional[List[int]] = None,
    ) -> None:
        stale: List[WebSocket] = []
        for ws, uid, role in list(self.staff_connections):
            if roles and role not in roles and (not user_ids or uid not in user_ids):
                continue
            if user_ids and not roles and uid not in user_ids:
                continue
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect_staff(ws)

    async def _send_to_trackers(self, report_id: str, payload: dict) -> None:
        stale: List[WebSocket] = []
        for ws in list(self.track_connections.get(report_id, [])):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect_tracker(ws, report_id)

    def emit_staff(
        self,
        event: str,
        data: dict,
        roles: Optional[List[str]] = None,
        user_ids: Optional[List[int]] = None,
    ) -> None:
        if not self.staff_connections:
            return
        payload = {"event": event, "data": data}
        self._schedule(self._send_to_staff(payload, roles=roles, user_ids=user_ids))

    def emit_tracker(self, report_id: str, event: str, data: dict) -> None:
        if report_id not in self.track_connections:
            return
        payload = {"event": event, "data": data}
        self._schedule(self._send_to_trackers(report_id, payload))

    def _schedule(self, coro) -> None:
        try:
            running = asyncio.get_running_loop()
            running.create_task(coro)
            return
        except RuntimeError:
            pass

        if self.loop and self.loop.is_running():
            asyncio.run_coroutine_threadsafe(coro, self.loop)
        else:
            try:
                coro.close()
            except Exception:
                pass


ws_manager = ConnectionManager()
