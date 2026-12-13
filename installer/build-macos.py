#!/usr/bin/env python3
"""Build unsigned macOS test bundles on any host; preserve Unix links and modes in ZIP."""
import argparse, base64, hashlib, io, json, os, plistlib, stat, struct, tarfile, tempfile, urllib.request, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
UA='SoulMate-macOS-build/1.0'
PACKAGES={
 'arm64': [('ffmpeg','@ffmpeg-installer/darwin-arm64','4.1.5'),('ffprobe','@ffprobe-installer/darwin-arm64','5.0.1')],
 'x64': [('ffmpeg','@ffmpeg-installer/darwin-x64','4.1.0'),('ffprobe','@ffprobe-installer/darwin-x64','5.1.0')],
}
def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=120) as response:
        return response.read()
def cached(url,cache):
    target=cache/hashlib.sha256(url.encode()).hexdigest()
    if not target.exists():
        print('Descargando '+url,flush=True)
        target.write_bytes(fetch(url))
    return target

def verify_macho(data,arch):
    expected={'x64':0x01000007,'arm64':0x0100000c}[arch]
    if data[:4]==b'\xcf\xfa\xed\xfe':
        cpus=[struct.unpack('<I',data[4:8])[0]]
    elif data[:4] in (b'\xca\xfe\xba\xbe',b'\xca\xfe\xba\xbf'):
        count=struct.unpack('>I',data[4:8])[0];stride=32 if data[:4]==b'\xca\xfe\xba\xbf' else 20
        cpus=[struct.unpack('>I',data[8+i*stride:12+i*stride])[0] for i in range(count)]
    else: raise ValueError('El ejecutable no es Mach-O')
    if expected not in cpus:raise ValueError('Arquitectura de ejecutable incorrecta: '+arch)

def add(out,name,data,mode=0o644):
    item=zipfile.ZipInfo(name);item.create_system=3;item.external_attr=(stat.S_IFREG|mode)<<16
    item.compress_type=zipfile.ZIP_DEFLATED
    out.writestr(item,data)

def source_files():
    files=[f for f in ROOT.glob('*.cjs') if f.name!='prepare.cjs']
    files += [ROOT/n for n in ['package.json','browser-bridge-config.json','README.md','LICENSE','THIRD-PARTY.txt','app.png'] if (ROOT/n).is_file()]
    for directory in ['ui','chrome-extension']:
        files += [f for f in (ROOT/directory).rglob('*') if f.is_file()]
    return files

def installer(arch):
    required='arm64' if arch=='arm64' else 'x86_64'
    return '''#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [ "$(uname -m)" != "REQUIRED_ARCH" ]; then
 echo "Este paquete es para REQUIRED_ARCH. Usa el ZIP correspondiente a tu Mac."
 read -r -p "Pulsa Enter para cerrar..." _
 exit 1
fi
APP="$PWD/SoulMate.app"
if [ ! -d "$APP" ]; then echo "Descomprime el ZIP completo antes de ejecutar este archivo."; exit 1; fi
printf '\\nSoulMate 1.0 para pruebas en macOS\\n'
printf 'Se aplicara una firma local ad-hoc a la app situada junto a este script.\\n'
printf 'No es una firma Developer ID de Apple y no cambia la seguridad del sistema.\\n'
read -r -p "Preparar esta copia y abrirla? [s/N] " answer
case "$answer" in s|S|si|SI) ;; *) exit 0 ;; esac
# The source contains no private signing identity. Sign nested code before the outer bundle.
while IFS= read -r -d '' binary; do
 if /usr/bin/file -b "$binary" | /usr/bin/grep -q 'Mach-O'; then
  /usr/bin/codesign --force --sign - "$binary"
 fi
done < <(/usr/bin/find "$APP/Contents/Resources/app/tools" "$APP/Contents/Resources/app/engine" -type f -print0)
/usr/bin/codesign --force --deep --sign - --entitlements "$PWD/SoulMate-entitlements.plist" "$APP"
/usr/bin/codesign --verify --deep --strict "$APP"
printf '\\nFirma local preparada. Si macOS bloquea la apertura, revisa Privacidad y seguridad.\\n'
/usr/bin/open "$APP"
'''.replace('REQUIRED_ARCH',required).encode()

def build(arch,output,cache,electron,manifest):
    electron_name=f'electron-v{electron}-darwin-{arch}.zip'
    release=f'https://github.com/electron/electron/releases/download/v{electron}/'
    archive=cached(release+electron_name,cache)
    sums=fetch(release+'SHASUMS256.txt').decode()
    expected=next(line.split()[0] for line in sums.splitlines() if line.split()[-1].lstrip('*')==electron_name)
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected:raise ValueError('Checksum Electron incorrecto')
    engine_url=f'https://github.com/slskd/slskd/releases/download/0.26.2/slskd-0.26.2-osx-{arch}.zip'
    engine=cached(engine_url,cache)
    yt_version='2026.10.26'
    yt_base=f'https://github.com/yt-dlp/yt-dlp/releases/download/{yt_version}/'
    yt=cached(yt_base+'yt-dlp_macos',cache).read_bytes()
    yt_sums=fetch(yt_base+'SHA2-256SUMS').decode()
    yt_hash=next(line.split()[0] for line in yt_sums.splitlines() if line.split()[-1].lstrip('*')=='yt-dlp_macos')
    if hashlib.sha256(yt).hexdigest()!=yt_hash:raise ValueError('Checksum yt-dlp incorrecto')
    verify_macho(yt,arch)
    tools=[('yt-dlp',yt)]
    provenance=[{'name':'Electron','version':electron,'url':release+electron_name,'sha256':expected},
                {'name':'slskd','version':'0.26.2','url':engine_url,'sha256':hashlib.sha256(engine.read_bytes()).hexdigest()},
                {'name':'yt-dlp','version':yt_version,'url':yt_base+'yt-dlp_macos','sha256':yt_hash}]
    licenses=[]
    for name,package,version in PACKAGES[arch]:
        metadata=json.loads(fetch(f'https://registry.npmjs.org/{package}/{version}'))
        tarball=cached(metadata['dist']['tarball'],cache).read_bytes()
        integrity=metadata['dist']['integrity'];algorithm,digest=integrity.split('-',1)
        if base64.b64encode(hashlib.new(algorithm,tarball).digest()).decode()!=digest:raise ValueError('Integridad npm incorrecta')
        with tarfile.open(fileobj=io.BytesIO(tarball),mode='r:gz') as tar:
            binary=tar.extractfile('package/'+name).read();verify_macho(binary,arch);tools.append((name,binary))
            for member in tar.getmembers():
                if member.isfile() and any(word in member.name.lower() for word in ['license','readme','package.json']):
                    licenses.append((name+'-'+Path(member.name).name,tar.extractfile(member).read()))
        provenance.append({'name':name,'package':package,'version':version,'url':metadata['dist']['tarball'],'integrity':integrity,'sha256':hashlib.sha256(binary).hexdigest()})
    target=output/f'SoulMate-1.0-macOS-{arch}-experimental.zip'
    print('Empaquetando '+target.name,flush=True)
    app='SoulMate.app/Contents/Resources/app/'
    with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as out:
        with zipfile.ZipFile(archive) as source:
            verify_macho(source.read('Electron.app/Contents/MacOS/Electron'),arch)
            for item in source.infolist():
                if not item.filename.startswith('Electron.app/'):continue
                if '/_CodeSignature/' in item.filename or item.filename.endswith('/Contents/Resources/default_app.asar'):continue
                name=item.filename.replace('Electron.app/','SoulMate.app/',1).replace('Electron Helper','SoulMate Helper').replace('Electron Login Helper','SoulMate Login Helper')
                data=source.read(item)
                if name=='SoulMate.app/Contents/MacOS/Electron':name='SoulMate.app/Contents/MacOS/SoulMate'
                if name=='SoulMate.app/Contents/Info.plist':
                    info=plistlib.loads(data);info.update({'CFBundleDisplayName':'SoulMate','CFBundleName':'SoulMate','CFBundleExecutable':'SoulMate','CFBundleIdentifier':'com.griffix.soulmate','CFBundleShortVersionString':'1.0.0','CFBundleVersion':'1.0.0'})
                    if tuple(map(int,info.get('LSMinimumSystemVersion','0').split('.'))) < (13,0):info['LSMinimumSystemVersion']='13.0'
                    if (ROOT/'app.png').is_file():info['CFBundleIconFile']='soulmate.icns'
                    data=plistlib.dumps(info)
                if name.endswith('/Contents/Info.plist') and ('SoulMate Helper' in name or 'SoulMate Login Helper' in name):
                    helper=next(part[:-4] for part in name.split('/') if part.startswith('SoulMate ') and part.endswith('.app'))
                    info=plistlib.loads(data);info.update({'CFBundleDisplayName':helper,'CFBundleName':helper,'CFBundleExecutable':helper,'CFBundleIdentifier':'com.griffix.soulmate.'+('loginhelper' if 'Login' in helper else 'helper')});data=plistlib.dumps(info)
                item.filename=name;out.writestr(item,data)
        with zipfile.ZipFile(archive) as source:
            for name in ['LICENSE','LICENSES.chromium.html']:
                if name in source.namelist():add(out,'SoulMate.app/Contents/Resources/licenses/'+name,source.read(name))
        png=(ROOT/'app.png').read_bytes();width=struct.unpack('>I',png[16:20])[0]
        icon_type={256:b'ic08',512:b'ic09',1024:b'ic10'}.get(width)
        if not icon_type:raise ValueError('Icono PNG de tamaño no soportado: '+str(width))
        icon=icon_type+struct.pack('>I',len(png)+8)+png
        add(out,'SoulMate.app/Contents/Resources/soulmate.icns',b'icns'+struct.pack('>I',len(icon)+8)+icon)
        for file in source_files():add(out,app+file.relative_to(ROOT).as_posix(),file.read_bytes())
        with zipfile.ZipFile(engine) as enginezip:
            binary=next(i for i in enginezip.infolist() if Path(i.filename).name=='slskd' and not i.is_dir())
            prefix=binary.filename[:-len('slskd')];verify_macho(enginezip.read(binary),arch)
            for item in enginezip.infolist():
                if item.is_dir() or not item.filename.startswith(prefix):continue
                name=item.filename[len(prefix):]
                if '..' in Path(name).parts or name.startswith('/'):raise ValueError('Ruta slskd no válida')
                mode=0o755 if name=='slskd' or name.endswith('.dylib') else 0o644
                add(out,app+'engine/'+name,enginezip.read(item),mode)
        for name,data in tools:add(out,app+'tools/'+name,data,0o755)
        for name,data in licenses:add(out,app+'tools/licenses/'+name,data)
        add(out,app+'tools/ffmpeg-GPLv3.txt',(ROOT/'tools/ffmpeg-LICENSE.txt').read_bytes())
        add(out,app+'tools/yt-dlp-LICENSE.txt',(ROOT/'tools/yt-dlp-LICENSE.txt').read_bytes())
        add(out,'SoulMate-entitlements.plist',plistlib.dumps({'com.apple.security.cs.allow-jit':True,'com.apple.security.cs.allow-unsigned-executable-memory':True,'com.apple.security.cs.disable-library-validation':True}))
        add(out,'PROCEDENCIA.json',json.dumps(provenance,ensure_ascii=False,indent=2).encode())
        add(out,'Preparar y abrir SoulMate.command',installer(arch),0o755)
        add(out,'LEEME.txt',f'''SoulMate 1.0 experimental para macOS 13 o posterior - {arch}
1. Descomprime TODO el ZIP con Utilidad de Compresion de macOS.
2. Ejecuta Preparar y abrir SoulMate.command desde Finder (Abrir con Terminal).
   Lee y confirma la firma local ad-hoc. El script firma solo la app de esta carpeta.
3. Puedes mover despues SoulMate.app a Aplicaciones; conserva el ZIP original.

Paquete preparado desde Windows, no probado en un Mac real. Sin firma Developer ID
ni notarizacion de Apple: macOS puede bloquear app y script. Si confias en el origen,
revisa Ajustes del Sistema > Privacidad y seguridad y autoriza esta copia.
No se cambia Gatekeeper ni se desactiva ninguna proteccion global.
No ejecutes dos copias simultaneas. Puerto extension Chrome: 127.0.0.1:17849.
La extension opcional esta en SoulMate.app/Contents/Resources/app/chrome-extension.
Incluye slskd, yt-dlp, FFmpeg y FFprobe nativos; no necesita Homebrew ni Python.
Preferencias propias en ~/Library/Application Support/Soul Modern.
Credenciales propias cifradas mediante el llavero de macOS; no incluye perfiles.
Las licencias y procedencia se incluyen dentro de la app y en PROCEDENCIA.json.
Las pruebas de audio, descarga, llavero y conexion Soulseek en Mac quedan pendientes.
'''.encode())
    with zipfile.ZipFile(target) as check:
        if check.testzip():raise ValueError('ZIP dañado')
        for name in ['SoulMate','../Resources/app/engine/slskd','../Resources/app/tools/ffmpeg','../Resources/app/tools/ffprobe','../Resources/app/tools/yt-dlp']:
            logical='SoulMate.app/Contents/MacOS/'+name
            normalized=os.path.normpath(logical).replace('\\','/')
            info=check.getinfo(normalized)
            if not (info.external_attr>>16)&0o111:raise ValueError('Faltan permisos de ejecución: '+normalized)
        if any('/tools/' in n and n.endswith('.exe') for n in check.namelist()):raise ValueError('Herramienta Windows en el paquete Mac')
    digest=hashlib.sha256(target.read_bytes()).hexdigest()
    target.with_suffix('.zip.sha256').write_text(digest+'  '+target.name+'\n',encoding='utf-8')
    manifest[arch]={'file':target.name,'sha256':digest,'bytes':target.stat().st_size,'native_execution_tested':False,'developer_id_signed':False,'notarized':False}
    print('LISTO '+target.name,flush=True)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--arch',choices=['both','arm64','x64'],default='both');parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();output=args.output.resolve();output.mkdir(parents=True,exist_ok=True)
    electron=json.loads((ROOT/'package.json').read_text(encoding='utf-8'))['devDependencies']['electron'];manifest={}
    with tempfile.TemporaryDirectory(prefix='.soulmate-mac-build-',dir=output) as temp:
        for arch in ['arm64','x64'] if args.arch=='both' else [args.arch]:build(arch,output,Path(temp),electron,manifest)
    (output/'SoulMate-macOS-build.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
if __name__=='__main__':main()
