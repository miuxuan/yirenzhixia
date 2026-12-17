"""Local video reader. The web service never sees cookies or raw input URLs."""
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import webbrowser
from pathlib import Path
from urllib.parse import urlsplit

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FF = imageio_ffmpeg.get_ffmpeg_exe()
DOMAINS = {"douyin": ("douyin.com", "iesdouyin.com"),
           "bilibili": ("bilibili.com", "b23.tv")}
CONFIG = ROOT / "config/video.local.json"


def belongs(host, domains):
    return any(host == d or host.endswith("." + d) for d in domains)


def platform(url):
    u = urlsplit(url)
    if u.scheme == "https" and not u.username and not u.password and u.port in (443, None):
        for site, domains in DOMAINS.items():
            if belongs(u.hostname or "", domains):
                return site
    raise ValueError("仅接受抖音或 B 站 HTTPS 视频链接，其他来源请使用本地文件。")


def cookie_copy(site, cfg, work):
    path = cfg[site].get("cookies")
    if not path:
        return None, "未启用"
    file = ROOT / path
    if not file.is_file():
        return None, "未找到，使用公开访问"
    lines = []
    for line in file.read_text(encoding="utf-8-sig").splitlines():
        row = line.removeprefix("#HttpOnly_")
        if not row.strip() or row.startswith("#"):
            continue
        fields = row.split("\t")
        if len(fields) != 7 or not fields[4].isdigit():
            raise ValueError(site + " 需要 Netscape cookies.txt，不能使用请求头或 JSON。")
        if belongs(fields[0].lower().lstrip("."), DOMAINS[site]):
            if int(fields[4]) == 0 or int(fields[4]) > time.time():
                lines.append(line)
    if not lines:
        return None, "无有效站点条目，使用公开访问"
    target = work / (site + ".txt")
    target.write_text("# Netscape HTTP Cookie File\n" + "\n".join(lines) + "\n", encoding="utf8")
    return str(target), "有未过期条目，尚未验证登录态"


class Quiet:
    def debug(self, *_): pass
    warning = error = info = debug


def obtain(url, cfg, temp):
    import yt_dlp
    site = platform(url)
    cookie, status = cookie_copy(site, cfg, temp)
    print(site, status)
    exe = temp / "ffmpeg.exe"
    try:
        os.link(FF, exe)
    except OSError:
        shutil.copyfile(FF, exe)
    opts = dict(cookiefile=cookie, ffmpeg_location=str(exe), noplaylist=True, max_downloads=None,
                playlistend=1, outtmpl=str(temp / "source.%(ext)s"), logger=Quiet(),
                quiet=True, noprogress=True, socket_timeout=18, retries=2,
                format="bv[height<=1080]+ba/b[height<=1080]/b/bv+ba")
    try:
        with yt_dlp.YoutubeDL(opts) as downloader:
            info = downloader.extract_info(url, download=True)
            if info.get("entries") is not None:
                info = next(x for x in info["entries"] if x)
            media = Path(info.get("filepath") or downloader.prepare_filename(info))
            if not media.is_file():
                media, = temp.glob("source.*")
            return media, str(info.get("title") or site), site, str(info.get("id", ""))
    except Exception:
        raise ValueError(site + " 读取失败。请核对视频链接、访问权限和 Cookie 有效期，或使用本地文件。") from None


def ff(*args):
    return subprocess.run([FF, "-nostdin", "-v", "error", *map(str, args)],
                          check=True, stdout=subprocess.PIPE).stdout


def make_grid(folder, rows, wave):
    offset=rows[0]["start"]
    for page in range(0, len(rows), 12):
        group = rows[page:page+12]
        grid = Image.new("RGB", (960, math.ceil(len(group)/3)*218+54), "#0c1719")
        draw = ImageDraw.Draw(grid)
        font = ImageFont.load_default(size=17)
        for j, r in enumerate(group):
            x, y = j % 3 * 320, j // 3 * 218
            with Image.open(folder / r["image"]) as frame:
                grid.paste(frame, (x,y))
            draw.text((x+8,y+184), f"#{page+j+1:02}   {r['start']:.2f} - {r['end']:.2f} s",
                      font=font, fill="#efd192")
        if wave:
            samples = memoryview(wave).cast("h")
            t0, t1 = group[0]["start"], group[-1]["end"]
            for x in range(960):
                a = int((t0-offset+(t1-t0)*x/960)*8000)
                b = int((t0-offset+(t1-t0)*(x+1)/960)*8000)
                h = min(24, max(map(abs,samples[a:b]),default=0)//800)
                draw.line((x,grid.height-27-h,x,grid.height-27+h),fill="#78c4b8")
        grid.save(folder / f"grid-{page//12+1:02}.jpg", quality=91)


def process(args, cfg, work):
    import av
    src = args.source or input("粘贴视频网址或本地文件路径：").strip().strip('"')
    if re.match(r"^https?://",src,re.I):
        media, title, site, source_id = obtain(src,cfg,work)
    else:
        media = Path(src).resolve()
        if not media.is_file():
            raise ValueError("本地文件不存在。")
        title, site, source_id = media.name, "本地", ""
    with av.open(str(media), options={"protocol_whitelist":"file"}) as stream:
        if not stream.streams.video or not stream.duration:
            raise ValueError("没有可读取的有限时长视频。")
        duration = stream.duration / av.time_base
        audio = bool(stream.streams.audio)
    start = args.start
    stop = min(duration,args.end if args.end is not None else duration)
    if not 0 <= start < stop:
        raise ValueError("检查开始和结束秒数。")
    base = ROOT / "video-library"
    base.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix=time.strftime("%Y%m%d-%H%M%S-"),dir=base))
    print("输出目录", folder, flush=True)
    movie = folder / "watch.mp4"
    ff("-ss",start,"-protocol_whitelist","file","-i",media,"-t",stop-start,
       "-map","0:v:0","-map","0:a:0?","-vf","scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1",
       "-c:v","libx264","-threads","4","-preset","veryfast","-pix_fmt","yuv420p",
       "-c:a","aac","-map_metadata","-1","-movflags","+faststart",movie)
    count = max(1,min(240,int(cfg["maxFrames"]),math.ceil((stop-start)*cfg["framesPerMinute"]/60)))
    step = (stop-start)/count
    ff("-i",movie,"-vf",f"fps=1/{step}:round=up,scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2",
       "-frames:v",count,"-q:v",3,folder/"frame-%03d.jpg")
    frames = sorted(folder.glob("frame-*.jpg"))
    if not frames:
        raise ValueError("无法生成分镜。")
    wave = ff("-i",movie,"-vn","-ac",1,"-ar",8000,"-f","s16le","pipe:1") if audio else None
    segments = []
    status = "未转写" if audio else "无音轨"
    if audio and cfg["transcribe"] and not args.no_asr:
        code = subprocess.call([sys.executable,str(ROOT/"scripts/transcribe.py"),str(movie),"--out",str(folder)])
        if code == 0:
            segments = json.loads((folder/"watch.mp4.json").read_text(encoding="utf8"))["segments"]
            for s in segments:
                s["start"]+=start
                s["end"]+=start
            status = "自动字幕 · 待核对"
        else:
            status = "未识别到语音或转写失败"
    rows = []
    for i, frame in enumerate(frames):
        a,b = start+i*step, stop if i==len(frames)-1 else start+(i+1)*step
        rows.append(dict(image=frame.name,start=round(a,3),end=round(b,3),
                         text=" ".join(s["text"] for s in segments if s["start"]<b and s["end"]>a)))
    make_grid(folder,rows,wave)
    data=dict(title=title,platform=site,source_id=source_id,start=start,end=stop,
              frames=rows,segments=segments,status=status)
    raw=json.dumps(data,ensure_ascii=False,indent=2)
    (folder/"storyboard.json").write_text(raw,encoding="utf8")
    template=(ROOT/"web/watch.html").read_text(encoding="utf8")
    player=folder/"index.html"
    player.write_text(template.replace("/*DATA*/",raw.replace("<","\\u003c")),encoding="utf8")
    print(status,player)
    if args.open:
        webbrowser.open(player.as_uri())


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source",nargs="?")
    parser.add_argument("--start",type=float,default=0)
    parser.add_argument("--end",type=float)
    for flag in ["open","no-asr","check"]:
        parser.add_argument("--"+flag,action="store_true")
    args=parser.parse_args()
    try:
        cfg=json.loads((CONFIG if CONFIG.exists() else ROOT/"config/video.example.json").read_text(encoding="utf-8-sig"))
        with tempfile.TemporaryDirectory() as temp:
            if args.check:
                for site in DOMAINS:
                    print(site,cookie_copy(site,cfg,Path(temp))[1])
            else:
                process(args,cfg,Path(temp))
    except (ValueError,OSError,KeyError,subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
