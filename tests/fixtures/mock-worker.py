from __future__ import annotations

import json
import sys
import time


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


def main() -> int:
    payload = json.loads(sys.stdin.read() or "{}")
    mode = payload.get("mode")

    if mode == "stream":
        emit({"type": "progress", "status": "running", "current": 0, "total": 1})
        emit({"type": "progress", "status": "completed", "current": 1, "total": 1})
        emit({"type": "result", "ok": True, "summary": {"completed": 1}})
        return 0

    if mode == "invalid-json":
        sys.stdout.write("not-json\n")
        sys.stdout.flush()
        return 0

    if mode == "hang":
        time.sleep(20)
        emit({"type": "result", "ok": True})
        return 0

    emit({"type": "error", "error": f"unknown mode: {mode}"})
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
