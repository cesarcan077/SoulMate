#ifndef AppSource
  #error AppSource must point to the clean packaged SoulMate folder
#endif
#ifndef BuildOutput
  #error BuildOutput is required
#endif
#define AppVersion "1.0.0"
[Setup]
AppId={{2D02E5F8-9A0D-4E22-B652-127B9B931F40}
AppName=SoulMate
AppVersion={#AppVersion}
AppVerName=SoulMate 1.0
AppPublisher=GRIFFIX
DefaultDirName={localappdata}\Programs\SoulMate
DefaultGroupName=SoulMate
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#BuildOutput}
OutputBaseFilename=SoulMate-1.0-Setup
SetupIconFile=..\app.ico
UninstallDisplayIcon={app}\SoulMate.exe
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
LicenseFile=..\LICENSE
VersionInfoVersion=1.0.0.0
VersionInfoCompany=GRIFFIX
VersionInfoDescription=SoulMate 1.0 Setup
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
[Files]
Source: "{#AppSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\chrome-extension\*"; DestDir: "{app}\ChromeExtension"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\SoulMate"; Filename: "{app}\SoulMate.exe"
Name: "{autodesktop}\SoulMate"; Filename: "{app}\SoulMate.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\SoulMate.exe"; Description: "{cm:LaunchProgram,SoulMate}"; Flags: nowait postinstall skipifsilent
