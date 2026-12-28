; The setup of SAEngine Hub, for the current user only. Compiled by scripts/setup.mjs, which passes
; Version (0.1.0-alpha.1), Numbers (0.1.0) and Source (the folder scripts/pack.mjs built).
#define Name "SAEngine Hub"
#define Repository "https://github.com/Prince-Khan-workspace/saengine-hub"

[Setup]
; Never change the id: Windows and later setups know the installed Hub by it.
AppId={{15973A6A-7480-4AD6-B8A8-FE7F67D7BA1C}
AppName={#Name}
AppVersion={#Version}
AppVerName={#Name} {#Version}
AppPublisher=SAEngine contributors
AppPublisherURL={#Repository}
AppSupportURL={#Repository}/issues
AppUpdatesURL={#Repository}/releases
VersionInfoVersion={#Numbers}
SourceDir={#Source}
; The other programs look for the Hub in this folder, so it cannot be changed.
DefaultDirName={localappdata}\Programs\{#Name}
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
LicenseFile={#Source}\LICENSE.txt
SetupIconFile={#Source}\resources\app\assets\icon.ico
UninstallDisplayIcon={app}\{#Name}.exe
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
SetupMutex=SAEngineHubSetup
; An open Hub is closed: it keeps nothing unsaved. Programs it started are not part of it and stay.
CloseApplications=force
RestartApplications=no

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; Nothing of an older version stays beside the new files.
Type: filesandordirs; Name: "{app}\resources\app"
Type: filesandordirs; Name: "{app}\resources\engine"
Type: filesandordirs; Name: "{app}\resources\sample"

[Files]
Source: "*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\{#Name}"; Filename: "{app}\{#Name}.exe"; WorkingDir: "{app}"; AppUserModelID: "SAEngine.Hub"
Name: "{userdesktop}\{#Name}"; Filename: "{app}\{#Name}.exe"; WorkingDir: "{app}"; AppUserModelID: "SAEngine.Hub"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Name}.exe"; Description: "{cm:LaunchProgram,{#Name}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; What Python wrote beside its files while running.
Type: filesandordirs; Name: "{app}\resources\engine"

[Code]
{ Counts the running processes called Name whose program file is inside Folder, and ends them when asked. }
function OwnProcesses(const Name, Folder: String; const Stop: Boolean): Integer;
var
  Locator, Service, Found, Process: Variant;
  I: Integer;
  Prefix, Path: String;
begin
  Result := 0;
  Prefix := Lowercase(AddBackslash(Folder));
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\cimv2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = "' + Name + '"');
    for I := 0 to Found.Count - 1 do
    begin
      Process := Found.ItemIndex(I);
      Path := '';
      if not VarIsNull(Process.ExecutablePath) then
        Path := Process.ExecutablePath;
      if Pos(Prefix, Lowercase(Path)) = 1 then
      begin
        Result := Result + 1;
        if Stop then
          Process.Terminate();
      end;
    end;
  except
    Log('Processes could not be listed: ' + GetExceptionMessage);
  end;
  if Stop and (Result > 0) then
    Sleep(1000);
end;

{ The project store the Hub's engine started can outlive the Hub and keeps the engine's files in use.
  It saves whole files only, and a program that still needs it starts its own. }
procedure StopEngine;
begin
  OwnProcesses('python.exe', ExpandConstant('{app}\resources'), True);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopEngine;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  Result := (OwnProcesses('{#Name}.exe', ExpandConstant('{app}'), False) = 0) or
    (SuppressibleMsgBox('SAEngine Hub is open and will be closed. Other programs and your projects are not touched.', mbConfirmation, MB_OKCANCEL, IDOK) = IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    OwnProcesses('{#Name}.exe', ExpandConstant('{app}'), True);
    StopEngine;
  end;
end;
