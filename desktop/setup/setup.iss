; The Windows installer, made with Inno Setup 6.7 from the folder that desktop/build.sh leaves in dist/ShowcaseAI:
;   ISCC /DVersion=0.2.0 desktop\setup\setup.iss
; It is also how the app updates itself: desktop/update_windows.go runs it with /SILENT.
#ifndef Version
  #error Say which version this is: /DVersion=1.2.3
#endif
#ifndef From
  #define From "..\..\dist\ShowcaseAI"
#endif
#ifndef Name
  #define Name "ShowcaseAI-Setup"
#endif

[Setup]
AppId=ShowcaseAI
AppName=ShowcaseAI
AppVersion={#Version}
AppVerName=ShowcaseAI
AppPublisher=ShowcaseAI
AppPublisherURL=https://github.com/OpenReleaseGit/ShowcaseAI
AppUpdatesURL=https://github.com/OpenReleaseGit/ShowcaseAI/releases
VersionInfoVersion={#Version}
VersionInfoDescription=ShowcaseAI Setup
DefaultDirName={autopf}\ShowcaseAI
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableWelcomePage=yes
DisableDirPage=no
DisableProgramGroupPage=yes
DisableReadyPage=yes
WizardStyle=modern dynamic hidebevels
WizardSizePercent=100,100
WizardImageFile=side.png
WizardSmallImageFile=mark.png
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\ShowcaseAI.exe
UninstallDisplayName=ShowcaseAI
OutputDir=..\..\dist
OutputBaseFilename={#Name}
#ifdef Quick
Compression=zip/1
#else
Compression=lzma2/max
SolidCompression=yes
#endif
LZMAUseSeparateProcess=yes
CloseApplications=yes
RestartApplications=no

[Messages]
SetupWindowTitle=ShowcaseAI Setup
WizardSelectDir=Install ShowcaseAI
SelectDirDesc=Choose a folder, or keep this one.
SelectDirLabel3=Your projects and videos are kept in your Documents folder.
SelectDirBrowseLabel=
FinishedHeadingLabel=ShowcaseAI is installed
FinishedLabelNoIcons=It looks for new versions by itself and tells you when there is one.
FinishedLabel=It looks for new versions by itself and tells you when there is one.
ClickFinish=

[Tasks]
Name: desktop; Description: "Put a shortcut on the desktop"

[InstallDelete]
; Files that the new version no longer has.
Type: filesandordirs; Name: "{app}\app"; Check: Ours

[Files]
Source: "{#From}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\ShowcaseAI"; Filename: "{app}\ShowcaseAI.exe"
Name: "{autodesktop}\ShowcaseAI"; Filename: "{app}\ShowcaseAI.exe"; Tasks: desktop

[Run]
Filename: "{app}\ShowcaseAI.exe"; Description: "Open ShowcaseAI"; Flags: nowait postinstall skipifsilent runasoriginaluser

[Code]
const Window = 'Local\ShowcaseAI-window';

{ One page asks everything: the folder, and this instead of a page of its own. }
var Desktop: TNewCheckBox;

procedure InitializeWizard;
begin
  Desktop := TNewCheckBox.Create(WizardForm);
  Desktop.Parent := WizardForm.SelectDirPage;
  Desktop.Left := WizardForm.DirEdit.Left;
  Desktop.Top := WizardForm.DirEdit.Top + WizardForm.DirEdit.Height + ScaleY(16);
  Desktop.Width := WizardForm.SelectDirPage.Width - Desktop.Left;
  Desktop.Height := ScaleY(20);
  Desktop.Caption := 'Put a shortcut on the &desktop';
  Desktop.Checked := WizardIsTaskSelected('desktop');
end;

function ShouldSkipPage(Page: Integer): Boolean;
begin
  Result := Page = wpSelectTasks;
end;

procedure CurPageChanged(Page: Integer);
begin
  if Page = wpSelectDir then WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;

{ An update keeps what was chosen the first time. }
function NextButtonClick(Page: Integer): Boolean;
begin
  if (Page = wpSelectDir) and not WizardSilent then
    if Desktop.Checked then WizardSelectTasks('desktop') else WizardSelectTasks('!desktop');
  Result := True;
end;

{ Someone may have picked a folder with things of their own in it. }
function Ours: Boolean;
begin
  Result := FileExists(ExpandConstant('{app}\app\server\index.mjs'));
end;

{ The app holds its files while it is open. An update waits for it to close, a person is asked to. }
function Closed(Quiet: Boolean): Boolean;
var I: Integer;
begin
  for I := 1 to 120 do begin
    if not CheckForMutexes(Window) then break;
    if Quiet then Sleep(500)
    else if MsgBox('ShowcaseAI is open. Close it, then choose OK.', mbInformation, MB_OKCANCEL) <> IDOK then break;
  end;
  Result := not CheckForMutexes(Window);
end;

function InitializeSetup: Boolean;
begin
  Result := Closed(WizardSilent);
end;

function InitializeUninstall: Boolean;
begin
  Result := Closed(UninstallSilent);
end;

{ Projects and videos in Documents are never touched. }
procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if (Step = usPostUninstall) and not UninstallSilent then
    if DirExists(ExpandConstant('{localappdata}\ShowcaseAI')) then
      if MsgBox('Also remove your ShowcaseAI settings and saved sign-ins from this PC?' + #13#10#13#10 + 'Your projects and videos stay in your Documents folder.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
        DelTree(ExpandConstant('{localappdata}\ShowcaseAI'), True, True, True);
end;
