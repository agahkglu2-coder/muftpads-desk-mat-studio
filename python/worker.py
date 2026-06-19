from __future__ import annotations

import json
import shutil
import sys
import tempfile
from pathlib import Path

from photoshop_bridge import PhotoshopBridge, PhotoshopBridgeError


def emit(payload: dict) -> None:
    sys.stdout.buffer.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
    sys.stdout.flush()


def read_request() -> dict:
    raw = sys.stdin.buffer.read().decode("utf-8")

    if not raw.strip():
        raise ValueError("Worker did not receive a JSON payload on stdin.")

    return json.loads(raw)


def stage_existing_file(source_path: str, staged_dir: str, staged_name: str) -> str:
    source = Path(source_path)

    if not source.exists():
        raise FileNotFoundError(f"Source file not found: {source_path}")

    extension = source.suffix.lower()
    destination = Path(staged_dir) / f"{staged_name}{extension}"
    shutil.copy2(source, destination)
    return str(destination)


def analyze(bridge: PhotoshopBridge, mockup_paths: list[str]) -> None:
    results: list[dict] = []

    for mockup_path in mockup_paths:
        try:
            with tempfile.TemporaryDirectory(prefix="mokcup-analyze-") as staged_dir:
                staged_mockup_path = stage_existing_file(mockup_path, staged_dir, "mockup")
                response = bridge.execute(
                    {
                        "action": "analyze",
                        "mockupPath": staged_mockup_path,
                    }
                )
            results.append(
                {
                    "mockupPath": mockup_path,
                    "candidates": response.get("candidates", []),
                    "error": "",
                }
            )
        except Exception as error:
            results.append(
                {
                    "mockupPath": mockup_path,
                    "candidates": [],
                    "error": str(error),
                }
            )

    emit({"type": "result", "ok": True, "results": results})


def run_batch(bridge: PhotoshopBridge, items: list[dict], image_format: str, jpeg_quality: int) -> None:
    total = len(items)
    completed = 0
    failed = 0

    emit(
        {
            "type": "progress",
            "phase": "bootstrap",
            "status": "running",
            "current": 0,
            "total": total,
        }
    )

    for index, item in enumerate(items, start=1):
        design_name = Path(item["designPath"]).name
        mockup_name = Path(item["mockupPath"]).name
        candidate_ids = item.get("candidateIds") or [item["candidateId"]]
        last_error = None

        try:
            for candidate_id in candidate_ids:
                try:
                    with tempfile.TemporaryDirectory(prefix="mokcup-run-") as staged_dir:
                        staged_mockup_path = stage_existing_file(item["mockupPath"], staged_dir, "mockup")
                        staged_design_path = stage_existing_file(item["designPath"], staged_dir, "design")
                        staged_output_path = str(Path(staged_dir) / f"output.{image_format}")

                        bridge.execute(
                            {
                                "action": "run-item",
                                "mockupPath": staged_mockup_path,
                                "designPath": staged_design_path,
                                "outputPath": staged_output_path,
                                "format": image_format,
                                "jpegQuality": jpeg_quality,
                                "candidateId": candidate_id,
                            }
                        )

                        Path(item["outputPath"]).parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(staged_output_path, item["outputPath"])
                        last_error = None
                        break
                except Exception as error:
                    last_error = error

            if last_error is not None:
                raise last_error

            completed += 1
            emit(
                {
                    "type": "progress",
                    "phase": "render",
                    "status": "completed",
                    "current": index,
                    "total": total,
                    "designPath": item["designPath"],
                    "mockupPath": item["mockupPath"],
                    "designName": design_name,
                    "mockupName": mockup_name,
                    "outputPath": item["outputPath"],
                }
            )
        except Exception as error:
            failed += 1
            emit(
                {
                    "type": "progress",
                    "phase": "render",
                    "status": "error",
                    "current": index,
                    "total": total,
                    "designPath": item["designPath"],
                    "mockupPath": item["mockupPath"],
                    "designName": design_name,
                    "mockupName": mockup_name,
                    "outputPath": item["outputPath"],
                    "error": str(error),
                }
            )

    emit(
        {
            "type": "result",
            "ok": True,
            "summary": {
                "total": total,
                "completed": completed,
                "failed": failed,
            },
        }
    )


def main() -> int:
    try:
        request = read_request()
        bridge = PhotoshopBridge()
        mode = request.get("mode")

        if mode == "analyze":
            analyze(bridge, request.get("mockupPaths", []))
            return 0

        if mode == "run":
            run_batch(
                bridge,
                request.get("items", []),
                request.get("format", "png"),
                int(request.get("jpegQuality", 92)),
            )
            return 0

        raise ValueError(f"Unsupported mode: {mode}")
    except Exception as error:
        emit({"type": "error", "error": str(error)})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
