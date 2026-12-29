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
; Python compares each source file's time with the one in its compiled copy. Times that were shifted by the
; time zone or rounded would make it compile the whole engine again on the engineer's computer.
TimeStampsInUTC=yes
TimeStampRounding=0
; An open Hub is closed first (PrepareToInstall below). This is for anything else that has its files open.
; Programs the Hub started are not part of it and stay.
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
{ Asks the windows of the running processes called Name inside Folder to close. }
procedure AskToClose(const Name, Folder: String);
var
  Locator, Service, Found, Process: Variant;
  I, Code: Integer;
  Prefix, Path: String;
begin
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
        Exec(ExpandConstant('{sys}\taskkill.exe'), '/PID ' + IntToStr(Process.ProcessId), '', SW_HIDE, ewWaitUntilTerminated, Code);
    end;
  except
    Log('Processes could not be asked to close: ' + GetExceptionMessage);
  end;
end;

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

{ The Hub's engine and the project store it started: both run from the engine's folder and keep its files
  in use, and the store can outlive the Hub by some seconds. The store saves whole files only, and a
  program that still needs one starts its own. Repeated, as an ending engine may just have started another. }
procedure StopEngine;
var
  Tries: Integer;
begin
  for Tries := 1 to 5 do
    if OwnProcesses('python.exe', ExpandConstant('{app}\resources'), True) +
       OwnProcesses('pythonw.exe', ExpandConstant('{app}\resources'), True) = 0 then
      Exit;
end;

function HubIsOpen: Boolean;
begin
  Result := OwnProcesses('{#Name}.exe', ExpandConstant('{app}'), False) > 0;
end;

{ Closes the Hub as its own close button does, so that it can finish a project it is writing, and ends it
  when it has not closed after 45 seconds. The gate test of saengine reads in the log which of the two
  it was: keep both texts. }
procedure CloseHub;
var
  Waited: Integer;
begin
  if not HubIsOpen then
    Exit;
  AskToClose('{#Name}.exe', ExpandConstant('{app}'));
  Waited := 0;
  while (Waited < 90) and HubIsOpen do
  begin
    Sleep(500);
    Waited := Waited + 1;
  end;
  if OwnProcesses('{#Name}.exe', ExpandConstant('{app}'), True) > 0 then
    Log('SAEngine Hub did not close and was ended.')
  else
    Log('SAEngine Hub closed when it was asked to.');
end;

function MayClose: Boolean;
begin
  Result := MsgBox('SAEngine Hub is open and will be closed. Other programs and your projects are not touched.', mbConfirmation, MB_OKCANCEL) = IDOK;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  { The Hub that started this setup for an update is closing by itself: give it a moment before asking. }
  if HubIsOpen then
    Sleep(2000);
  if HubIsOpen and not WizardSilent then
    if not MayClose then
    begin
      Result := 'SAEngine Hub is still open. Close it, then go back and install again.';
      Exit;
    end;
  CloseHub;
  StopEngine;
end;

function InitializeUninstall: Boolean;
begin
  Result := UninstallSilent or not HubIsOpen or MayClose;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    CloseHub;
    StopEngine;
  end;
end;
