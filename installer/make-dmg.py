#!/usr/bin/env python3
"""Build and validate a native ad-hoc-signed DMG on macOS, with no private assets."""
import argparse,hashlib,json,os,plistlib,shutil,subprocess,sys,tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def run(*args,**kwargs):
 return subprocess.run([str(a) for a in args],check=True,timeout=kwargs.pop('timeout',180),**kwargs)
def sign(app,entitlements):
 for folder in ['tools','engine']:
  for file in (app/'Contents/Resources/app'/folder).rglob('*'):
   if file.is_file() and 'Mach-O' in subprocess.check_output(['/usr/bin/file','-b',str(file)],text=True):run('/usr/bin/codesign','--force','--sign','-',file)
 run('/usr/bin/codesign','--force','--deep','--sign','-','--entitlements',entitlements,app)
 run('/usr/bin/codesign','--verify','--deep','--strict',app)
def main():
 p=argparse.ArgumentParser();p.add_argument('--arch',choices=['arm64','x64'],required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 if sys.platform!='darwin':raise SystemExit('A real macOS host is required to create a DMG')
 expected='arm64' if a.arch=='arm64' else 'x86_64'
 if os.uname().machine!=expected:raise SystemExit('The runner architecture does not match the requested DMG')
 output=a.output.resolve();output.mkdir(parents=True,exist_ok=True)
 run(sys.executable,ROOT/'installer/build-macos.py','--arch',a.arch,'--output',output,timeout=900)
 archive=output/f'SoulMate-1.0-macOS-{a.arch}-experimental.zip'
 with tempfile.TemporaryDirectory(prefix='soulmate-dmg-') as temp:
  stage=Path(temp);run('/usr/bin/ditto','-x','-k',archive,stage)
  app=stage/'SoulMate.app'
  # Rebuild the app with Electron Packager on the native Mac host. It owns helper
  # bundle identifiers, executable naming and framework layout for this platform.
  payload=stage/'public-source';shutil.move(app/'Contents/Resources/app',payload)
  icon=stage/'soulmate.icns';shutil.copy2(app/'Contents/Resources/soulmate.icns',icon)
  shutil.rmtree(app)
  version=json.loads((ROOT/'package.json').read_text())['devDependencies']['electron']
  run('node',ROOT/'node_modules/@electron/packager/bin/electron-packager.mjs',payload,'SoulMate','--platform=darwin','--arch='+a.arch,'--electron-version='+version,'--out='+str(stage/'native'),'--overwrite','--no-asar','--prune=false','--app-bundle-id=com.griffix.soulmate','--icon='+str(icon),timeout=300)
  shutil.move(stage/'native'/('SoulMate-darwin-'+a.arch)/'SoulMate.app',app)
  shutil.rmtree(stage/'native');shutil.rmtree(payload);icon.unlink()
  resources=app/'Contents/Resources/app';tools=resources/'tools'
  if any(f.suffix.lower() in ['.mp3','.wav','.m4a','.flac','.exe','.pfx','.pem'] for f in (resources/'ui').rglob('*') if f.is_file()):raise SystemExit('Private audio or unsupported binary in public bundle')
  sign(app,stage/'SoulMate-entitlements.plist')
  for tool in ['ffmpeg','ffprobe'] :run(tools/tool,'-version',stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  run(tools/'yt-dlp','--version');run(resources/'engine/slskd','--version')
  env={**os.environ,'SOULMATE_TEST_TOOLS':str(tools)}
  tests=subprocess.run(['node','--test','--test-concurrency=1',*map(str,sorted((ROOT/'test').glob('*.test.cjs')))],env=env,capture_output=True,text=True,timeout=180)
  (output/f'native-tests-{a.arch}.log').write_text(tests.stdout+'\n'+tests.stderr)
  print(tests.stdout,flush=True)
  if tests.returncode:print(tests.stderr,flush=True);raise SystemExit('Native tests failed: '+str(tests.returncode))
  run(sys.executable,'-m','unittest','discover','-s',ROOT/'test','-p','test_*.py')
  binary=app/'Contents/MacOS/SoulMate'
  process=subprocess.Popen([str(binary),'--smoke','--preview','--disable-gpu','--disable-audio-output'],cwd=stage,env={**os.environ,'ELECTRON_ENABLE_LOGGING':'1','ELECTRON_ENABLE_STACK_DUMPING':'1'},stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
  try:stdout,stderr=process.communicate(timeout=90)
  except subprocess.TimeoutExpired:
   process.kill();stdout,stderr=process.communicate();(output/f'native-ui-{a.arch}.log').write_text(stdout+'\n'+stderr)
   error=resources/'smoke-error.txt'
   if error.exists():print(error.read_text(),flush=True)
   trace=resources/'smoke-trace.log'
   if trace.exists():print(trace.read_text(),flush=True)
   print(stderr,flush=True);raise SystemExit('Native UI timed out')
  (output/f'native-ui-{a.arch}.log').write_text(stdout+'\n'+stderr)
  if process.returncode:print(stderr,flush=True)
  report=resources/'smoke-preview.json'
  if not report.exists() or not json.loads(report.read_text())['ok']:
   error=resources/'smoke-error.txt';raise SystemExit(error.read_text() if error.exists() else 'Native UI smoke report missing')
  (output/f'native-check-{a.arch}.json').write_text(json.dumps({'arch':a.arch,'native_tools':True,'unit_tests':True,'native_ui_smoke':True,'hardware_audio_tested':False,'private_media_included':False},indent=2)+'\n')
  for name in ['test-profile','screenshots']:
   target=resources/name
   if target.exists():shutil.rmtree(target)
  for target in resources.glob('smoke-*'):target.unlink()
  sign(app,stage/'SoulMate-entitlements.plist')
  # Only the app, an Applications shortcut and public installation notes enter the DMG.
  for name in ['Preparar y abrir SoulMate.command','SoulMate-entitlements.plist']:(stage/name).unlink(missing_ok=True)
  (stage/'LEEME.txt').write_text('''SoulMate 1.0 - macOS experimental\n\nArrastra SoulMate.app a Aplicaciones. Requiere macOS 13 o posterior.\nPaquete con firma local ad-hoc; sin Developer ID ni notarizacion de Apple.\nmacOS puede bloquear su primera apertura: revisa Privacidad y seguridad\nsi confias en el origen. No se desactiva ninguna proteccion del sistema.\n\nIncluye motores nativos y metadatos/portadas automaticos.\nNo incluye musica privada, perfiles ni credenciales.\nProbado mediante herramientas, pruebas unitarias e interfaz de demostracion\nen un runner macOS nativo. Falta validacion en equipos de usuarios.\n''')
  (stage/'Aplicaciones').symlink_to('/Applications')
  dmg=output/f'SoulMate-1.0-macOS-{a.arch}.dmg'
  run('/usr/bin/hdiutil','create','-volname','SoulMate 1.0','-srcfolder',stage,'-ov','-format','UDZO',dmg,timeout=300)
  run('/usr/bin/hdiutil','verify',dmg,timeout=120)
  checksum=hashlib.sha256(dmg.read_bytes()).hexdigest();dmg.with_suffix('.dmg.sha256').write_text(checksum+'  '+dmg.name+'\n')
 print('DMG validated:',dmg.name,flush=True)
if __name__=='__main__':main()
