import json
import asyncio

from app import redis_client as redis_module
from app.lobby import room_manager


class FakeRedis:
    def __init__(self):
        self.values = {}
        self.expiration = None

    def setex(self, key, ttl, value):
        self.expiration = ttl
        self.values[key] = value

    def get(self, key):
        return self.values.get(key)

    def delete(self, key):
        return self.values.pop(key, None)


def test_save_room_state_filters_non_json_values_and_sets_two_hour_ttl(monkeypatch):
    client = FakeRedis()
    monkeypatch.setattr(redis_module, "redis_client", client)

    redis_module.save_room_state(
        "ABCD",
        {
            "code": "ABCD",
            "players": [{"id": "player-1", "websocket": object()}],
            "socket_set": {object()},
        },
    )

    assert client.expiration == 7200
    assert json.loads(client.values["room:ABCD"]) == {
        "code": "ABCD",
        "players": [{"id": "player-1"}],
    }


def test_room_state_can_be_loaded_and_deleted(monkeypatch):
    client = FakeRedis()
    client.values["room:ABCD"] = json.dumps({"code": "ABCD"})
    monkeypatch.setattr(redis_module, "redis_client", client)

    assert redis_module.get_room_state("ABCD") == {"code": "ABCD"}
    redis_module.delete_room_state("ABCD")
    assert redis_module.get_room_state("ABCD") is None


def test_room_session_tokens_are_included_in_redis_snapshots(monkeypatch):
    client = FakeRedis()
    monkeypatch.setattr(redis_module, "redis_client", client)

    redis_module.save_room_state(
        "ABCD",
        {"code": "ABCD", "players": [{"id": "player-1", "sessionToken": "session-secret"}]},
    )

    assert json.loads(client.values["room:ABCD"])["players"][0]["sessionToken"] == "session-secret"


def test_redis_helpers_are_noops_without_a_configured_client(monkeypatch):
    monkeypatch.setattr(redis_module, "redis_client", None)

    redis_module.save_room_state("ABCD", {"code": "ABCD"})
    assert redis_module.get_room_state("ABCD") is None
    redis_module.delete_room_state("ABCD")


def test_join_room_restores_persisted_state(monkeypatch):
    room = {
        "code": "ABCD",
        "phase": "lobby",
        "players": [{"id": "player-1", "connected": True}],
    }
    room_manager.rooms.pop("ABCD", None)
    monkeypatch.setattr(room_manager, "get_room_state", lambda code: room)

    restored = room_manager.join_room("abcd")

    assert restored is room
    assert restored["players"][0]["connected"] is False
    assert restored["players"][0]["disconnected_at"] is not None
    room_manager.rooms.pop("ABCD", None)


def test_successful_room_event_persists_updated_room(monkeypatch):
    from app import main

    room = {"code": "ABCD", "phase": "lobby", "players": [{"id": "player-1", "connected": True}]}
    main.rooms["ABCD"] = room
    websocket = type("WebSocketStub", (), {"scope": {"room_code": "ABCD"}})()
    saved = []

    async def update_room(*_):
        room["phase"] = "discussion"

    monkeypatch.setattr(main, "_handle_event", update_room)
    monkeypatch.setattr(main, "save_room_state", lambda code, state: saved.append((code, state.copy())))

    asyncio.run(main.handle_event(websocket, "room:test", {}))

    assert saved == [("ABCD", {"code": "ABCD", "phase": "discussion", "players": [{"id": "player-1", "connected": True}]})]
    main.rooms.pop("ABCD", None)


def test_empty_room_event_deletes_persisted_room(monkeypatch):
    from app import main

    room = {"code": "ABCD", "players": []}
    main.rooms["ABCD"] = room
    websocket = type("WebSocketStub", (), {"scope": {"room_code": "ABCD"}})()
    deleted = []

    async def no_op(*_):
        return None

    monkeypatch.setattr(main, "_handle_event", no_op)
    monkeypatch.setattr(main, "delete_room_state", deleted.append)

    asyncio.run(main.handle_event(websocket, "room:test", {}))

    assert "ABCD" not in main.rooms
    assert deleted == ["ABCD"]
