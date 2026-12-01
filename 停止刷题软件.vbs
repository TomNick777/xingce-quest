Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
repoDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = repoDir
WshShell.Run "node server/stopper.mjs", 0, True
MsgBox "XINGCE QUEST 后台服务已停止。", 64, "刷题软件"
