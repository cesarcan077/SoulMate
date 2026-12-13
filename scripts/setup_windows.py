"""Prepare official Windows engines; requires an existing FFmpeg/FFprobe bin folder."""
import argparse,hashlib,io,shutil,tempfile,urllib.request,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
UA='SoulMate-setup/1.0'
def download(url):
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=120) as response:return response.read()
def main():
 p=argparse.ArgumentParser();p.add_argument('--ffmpeg-dir',type=Path,required=True);args=p.parse_args()
 for name in ['ffmpeg.exe','ffprobe.exe']:
  if not (args.ffmpeg_dir/name).is_file():raise SystemExit('Missing '+name+' in the provided folder')
 engine=download('https://github.com/slskd/slskd/releases/download/0.26.2/slskd-0.26.2-win-x64.zip')
 if hashlib.sha256(engine).hexdigest()!='ffe186ecbedce15bf19b6a690c6213c669f34acc793ef53aa92390a5cd9c48f0':raise SystemExit('Unexpected slskd hash; no files extracted')
 with zipfile.ZipFile(io.BytesIO(engine)) as archive:
  binary=next(i for i in archive.infolist() if Path(i.filename).name=='slskd.exe');prefix=binary.filename[:-len('slskd.exe')]
  for item in archive.infolist():
   if item.is_dir() or not item.filename.startswith(prefix):continue
   name=item.filename[len(prefix):];target=(ROOT/'engine'/name).resolve()
   if not target.is_relative_to((ROOT/'engine').resolve()):raise SystemExit('Unsafe archive path')
   target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(archive.read(item))
 yt=download('https://github.com/yt-dlp/yt-dlp/releases/download/2026.10.26/yt-dlp.exe')
 if hashlib.sha256(yt).hexdigest()!='f5389d3698ecde4ef06f4e6b1ce0294fe9ac1396228c8990b8d3416d6d177a7d':raise SystemExit('Unexpected yt-dlp hash')
 (ROOT/'tools').mkdir(exist_ok=True);(ROOT/'tools/yt-dlp.exe').write_bytes(yt)
 for name in ['ffmpeg.exe','ffprobe.exe']:shutil.copy2(args.ffmpeg_dir/name,ROOT/'tools'/name)
 print('Windows tools ready. Preserve the licenses of your FFmpeg distribution.')
if __name__=='__main__':main()
