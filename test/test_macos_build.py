import importlib.util,struct,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('macbuild',Path(__file__).resolve().parents[1]/'installer'/'build-macos.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class MacBuildTests(unittest.TestCase):
 def test_rejects_wrong_binary_architecture(self):
  arm=b'\xcf\xfa\xed\xfe'+struct.pack('<I',0x0100000c)+b'\0'*24
  module.verify_macho(arm,'arm64')
  with self.assertRaises(ValueError):module.verify_macho(arm,'x64')
  with self.assertRaises(ValueError):module.verify_macho(b'MZ'+b'\0'*32,'arm64')
 def test_installer_is_local_and_requires_confirmation(self):
  script=module.installer('arm64').decode()
  self.assertIn('"$(uname -m)" != "arm64"',script)
  self.assertIn('read -r -p',script)
  self.assertIn('codesign --verify --deep --strict',script)
  self.assertNotIn('sudo ',script)
  self.assertNotIn('xattr ',script)
  self.assertNotIn('spctl ',script)
 def test_entrypoint_relative_dependencies_are_packaged(self):
  import re
  files=set(module.source_files())
  main=(module.ROOT/'main.cjs').read_text(encoding='utf-8')
  for dependency in re.findall(r"require\(['\"](\./[^'\"]+)['\"]\)",main):
   self.assertIn((module.ROOT/dependency).resolve(),files,dependency)
 def test_source_has_no_profile_or_windows_binaries(self):
  files=module.source_files()
  self.assertTrue(any(f.name=='platform.cjs' for f in files))
  self.assertFalse(any(f.suffix=='.exe' or 'test-profile' in f.parts or 'preferences.json'==f.name for f in files))
if __name__=='__main__':unittest.main()
