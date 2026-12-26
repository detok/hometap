#define AppVersion GetEnv("HT_VERSION")
[Setup]
AppId=detok.HomeTap
AppName=HomeTap
AppPublisher=detok
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\HomeTap
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
WizardStyle=modern
DisableProgramGroupPage=yes
DisableDirPage=yes
SetupIconFile=web\home.ico
UninstallDisplayIcon={app}\HomeTap.exe
OutputDir=dist
OutputBaseFilename=HomeTapSetup
Compression=lzma2
SolidCompression=yes
CloseApplications=no
RestartApplications=no
SetupMutex=Local\HomeTap.Setup
[Files]
Source: "dist\HomeTap\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{userprograms}\HomeTap"; Filename: "{app}\HomeTap.exe"
[Run]
Filename: "{app}\HomeTap.exe"; Flags: nowait skipifsilent
Filename: "{app}\HomeTap.exe"; Parameters: "--no-browser"; Flags: nowait skipifnotsilent; Check: IsUpdate
[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "HomeTap"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\HomeTap"; Flags: uninsdeletekey
[UninstallDelete]
Type: files; Name: "{localappdata}\HomeTap\Updates\HomeTap-*.exe"
Type: dirifempty; Name: "{localappdata}\HomeTap\Updates"
[Code]
function OpenEvent(Access: LongWord; Inherit: Boolean; Name: String): THandle;
 external 'OpenEventW@kernel32.dll stdcall';
function SignalEvent(Event: THandle): Boolean;
 external 'SetEvent@kernel32.dll stdcall';
function ReleaseHandle(Event: THandle): Boolean;
 external 'CloseHandle@kernel32.dll stdcall';
function IsUpdate: Boolean;
begin
 Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;
function StopHub: Boolean;
var
 Handle: THandle;
 I: Integer;
begin
 Handle := OpenEvent(2,False,'Local\HomeTap.Stop');
 if Handle <> 0 then begin
   SignalEvent(Handle);
   ReleaseHandle(Handle);
 end;
 for I := 1 to 150 do begin
   if not CheckForMutexes('Local\HomeTap.Hub') then break;
   Sleep(100);
 end;
 Result := not CheckForMutexes('Local\HomeTap.Hub');
end;
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
 Result := '';
 if not StopHub then Result := 'Please exit HomeTap from the tray and try again.';
end;
function InitializeUninstall(): Boolean;
begin
 Result := StopHub;
 if not Result then MsgBox('Please exit HomeTap and retry.',mbError,MB_OK);
end;
