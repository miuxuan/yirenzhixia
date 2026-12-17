"""Local, offline transcription to timestamped draft captions."""
import argparse
import json
from pathlib import Path
import ctypes
import subprocess

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "models/faster-whisper-large-v3-turbo"


def gpu_ready():
    try:
        import ctranslate2
        if not ctranslate2.get_cuda_device_count():
            return False
        for lib in ("cublas64_12.dll", "cudnn64_9.dll"):
            ctypes.WinDLL(lib)
        return True
    except (AttributeError, OSError, RuntimeError):
        return False


def timestamp(seconds):
    minutes, ms = divmod(round(seconds * 1000), 60000)
    return f"{minutes//60:02}:{minutes%60:02}:{ms//1000:02},{ms%1000:03}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("media", type=Path)
    parser.add_argument("--device", choices=("auto", "cuda", "cpu"), default="auto")
    parser.add_argument("--language", default="zh")
    parser.add_argument("--out", type=Path, default=ROOT / "database/transcripts")
    parser.add_argument("--prompt", default=None, help="Override the Chinese glossary")
    args = parser.parse_args()
    if args.prompt is None and args.language == "zh":
        args.prompt = "异人之下，冯宝宝，张楚岚，防御，反击。"
    if not args.media.is_file():
        parser.error("找不到本地媒体文件")
    args.out.mkdir(exist_ok=True, parents=True)
    files = [args.out / (args.media.name + ext) for ext in (".json", ".srt")]
    if any(p.exists() for p in files):
        parser.error("已有同名转写，请用 --out 指定新目录")
    from faster_whisper import WhisperModel
    device = args.device
    if device == "auto":
        device = "cuda" if gpu_ready() else "cpu"
    model = WhisperModel(str(MODEL), device=device, local_files_only=True, cpu_threads=4,
                         compute_type="int8_float16" if device == "cuda" else "int8")
    import imageio_ffmpeg
    import numpy as np
    pcm = subprocess.check_output([imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-v", "error",
                                   "-protocol_whitelist", "file", "-i", str(args.media.resolve()),
                                   "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"])
    segments, info = model.transcribe(np.frombuffer(pcm, dtype="<f4").copy(), language=args.language,
                                      beam_size=3, initial_prompt=args.prompt, vad_filter=True)
    rows = [dict(start=s.start, end=s.end, text=s.text.strip(), avg_logprob=s.avg_logprob)
            for s in segments]
    if not rows:
        parser.error("没有检测到语音，未写入文件")
    result = dict(media=args.media.name, model=MODEL.name, device=device, language=info.language,
                  status="待人工复核", segments=rows)
    captions = "\n".join(f"{i}\n{timestamp(s['start'])} --> {timestamp(s['end'])}\n{s['text']}\n"
                         for i, s in enumerate(rows, 1))
    files[0].write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf8")
    files[1].write_text(captions, encoding="utf8")
    print(device, len(rows), files[1])


if __name__ == "__main__":
    main()
