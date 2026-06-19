from __future__ import annotations

import json
from pathlib import Path


class PhotoshopBridgeError(RuntimeError):
    """Raised when Photoshop automation fails."""


class PhotoshopBridge:
    def __init__(self, script_path: str | Path | None = None) -> None:
        self.script_path = Path(script_path or Path(__file__).with_name("photoshop_script.jsx"))
        self._app = None
        self._script_source = None

    def _get_app(self):
        if self._app is not None:
            return self._app

        try:
            import win32com.client  # type: ignore
        except ModuleNotFoundError as error:
            raise PhotoshopBridgeError(
                "pywin32 is not installed. Run `pip install -r requirements.txt` to enable Photoshop automation."
            ) from error

        try:
            self._app = win32com.client.Dispatch("Photoshop.Application")
        except Exception as error:  # pragma: no cover - depends on local Photoshop install
            raise PhotoshopBridgeError(
                "Photoshop.Application COM object could not be created. "
                f"Confirm that desktop Photoshop is installed and responsive. Details: {error}"
            ) from error

        return self._app

    def _get_script_source(self) -> str:
        if self._script_source is None:
            self._script_source = self.script_path.read_text(encoding="utf-8")
        return self._script_source

    def execute(self, payload: dict) -> dict:
        app = self._get_app()
        payload_text = json.dumps(payload, ensure_ascii=False)
        script = f"{self._get_script_source()}\n__mockupWorkerMain({json.dumps(payload_text)});"

        try:
            result = app.DoJavaScript(script)
        except Exception as error:  # pragma: no cover - depends on local Photoshop install
            raise PhotoshopBridgeError(str(error)) from error

        if not result:
            return {}

        try:
            parsed = json.loads(result)
        except json.JSONDecodeError as error:
            raise PhotoshopBridgeError(f"Photoshop returned invalid JSON: {result}") from error

        if parsed.get("ok") is False:
            raise PhotoshopBridgeError(parsed.get("error") or "Unknown Photoshop automation error.")

        return parsed
