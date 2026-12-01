Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
repoDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = repoDir
WshShell.Run "node server/launcher.mjs", 0, False
