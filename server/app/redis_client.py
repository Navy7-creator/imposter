import json
import os

import redis
from dotenv import load_dotenv

load_dotenv()

REDIS_URL = os.getenv("REDIS_URL")
redis_client = redis.from_url(REDIS_URL, decode_responses=True) if REDIS_URL else None
ROOM_TTL_SECONDS = 7200
_SKIP = object()


def _json_safe(value):
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, dict):
        return {
            key: safe_value
            for key, item in value.items()
            if isinstance(key, str)
            and (safe_value := _json_safe(item)) is not _SKIP
        }
    if isinstance(value, (list, tuple)):
        return [
            safe_value
            for item in value
            if (safe_value := _json_safe(item)) is not _SKIP
        ]
    return _SKIP


def save_room_state(room_code: str, room_data: dict):
    if redis_client is None:
        return
    safe_room_data = _json_safe(room_data)
    if safe_room_data is _SKIP:
        raise TypeError("Room state must be JSON serializable")
    redis_client.setex(
        f"room:{room_code}",
        ROOM_TTL_SECONDS,
        json.dumps(safe_room_data),
    )


def get_room_state(room_code: str) -> dict | None:
    if redis_client is None:
        return None
    serialized = redis_client.get(f"room:{room_code}")
    if serialized is None:
        return None
    room_data = json.loads(serialized)
    return room_data if isinstance(room_data, dict) else None


def delete_room_state(room_code: str):
    if redis_client is not None:
        redis_client.delete(f"room:{room_code}")
