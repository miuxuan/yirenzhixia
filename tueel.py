"""Windows ngrok launcher for the local Yiren library."""
import asyncio
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent
STATE = ROOT / ".tunnel"
PORT = int(os.getenv("YIREN_PORT", "17826"))
IDENTITY = hashlib.sha256(str(ROOT).encode()).hexdigest()


def healthy():
    conn = http.client.HTTPConnection("127.0.0.1", PORT, timeout=3)
    try:
        conn.request("GET", "/health")
        response = conn.getresponse()
        if response.status != 200 or response.getheader("X-Yiren-Library") != IDENTITY:
            raise RuntimeError("端口上的服务不是本项目，已拒绝转发。")
        return True
    except ConnectionRefusedError:
        return False
    finally:
        conn.close()


async def main():
    import ngrok
    cfg = json.loads((ROOT / "config/servers.json").read_text(encoding="utf-8-sig"))
    token = cfg.get("NGROK_AUTH_TOKEN_2", "").strip()
    if not token:
        raise RuntimeError("请配置 config/servers.json 中的 NGROK_AUTH_TOKEN_2")
    STATE.mkdir(exist_ok=True)
    proc = url = None
    try:
        if not healthy():
            node = shutil.which("node") or str(Path.home()/".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe")
            proc = subprocess.Popen([node, "scripts/library.mjs", "serve"], cwd=ROOT,
                                    env={**os.environ, "YIREN_PRIVATE":"0", "YIREN_OPEN":"0"})
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError("资料库启动失败。")
                if healthy():
                    break
                time.sleep(.5)
            else:
                raise RuntimeError("等待资料库超时。")
        print("资料库已就绪，正在连接 ngrok…", flush=True)
        session = await ngrok.SessionBuilder().authtoken(token).connect()
        endpoint = session.http_endpoint().scheme("https")
        domain = cfg.get("NGROK_DOMAIN", "").strip()
        if domain:
            endpoint.domain(domain)
        listener = await endpoint.listen_and_forward(f"http://127.0.0.1:{PORT}")
        url = listener.url()
        if not url.startswith("https://"):
            raise RuntimeError("未获得 HTTPS 地址。")
        (STATE/"url.txt").write_text(url, encoding="utf8")
        print(f"公网地址 {url}\n公开只读，访客无需登录\n按 Ctrl+C 停止。", flush=True)
        while healthy():
            await asyncio.sleep(5)
    finally:
        if url:
            (STATE/"url.txt").unlink(missing_ok=True)
            await listener.close()
        if proc and proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
    except Exception as error:
        # Never display agent errors verbatim: they may contain credentials.
        msg = str(error)
        code = re.search(r"ERR_NGROK_\d+", msg)
        detail = code.group() if code else type(error).__name__
        if detail == "ERR_NGROK_334":
            address = re.search(r"https://[a-zA-Z0-9.-]+\.ngrok(?:-free)?\.(?:app|dev|io)",msg)
            detail += " 地址已被占用 "+(address.group() if address else "")+"，请在 ngrok 控制台检查在线端点，或配置可用的 NGROK_DOMAIN。"
        elif isinstance(error, RuntimeError) and re.match(r"[\u4e00-\u9fff]", msg):
            detail = msg
        elif "connect" in msg.lower():
            detail += " 连接失败"
        elif "scheme" in msg:
            detail += " SDK 配置不兼容"
        sys.exit("隧道启动或运行失败：" + detail)

