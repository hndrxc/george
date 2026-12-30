# George

George checks English as you type in Chrome. [Harper](https://github.com/Automattic/harper) catches errors immediately. An optional local Qwen model checks sentences after you pause. George sends text only to your own machine.

## Set up on Windows

1. Extract `george-chrome.zip` to a permanent folder. Building from source instead? Install the [build tools](docs/contributors/environment.md), run `just build-chrome` from the repository root in WSL, and use `packages/chrome-plugin/build`.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`. Pin George and refresh your writing tabs. Harper works without any server.
3. For local suggestions, install [Node.js](https://nodejs.org/) 22.12+ and [Ollama](https://ollama.com/download/windows). Copy the **Extension ID** from George → **Settings**. Run this in Windows PowerShell from the repository root, not inside the ZIP:

```powershell
$id = Read-Host 'George extension ID'
$ollama = "$env:LOCALAPPDATA\George\ollama-0.40.26\ollama.exe"
if (!(Test-Path $ollama)) { $ollama = (Get-Command ollama.exe).Source }
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\packages\george-server\startup.ps1 -ExtensionId $id -OllamaPath $ollama
```

Leave that window open. The launcher starts George on `127.0.0.1:4747` and starts or reuses Ollama on `127.0.0.1:11434`. If George says **Model not installed**, run `ollama pull qwen3.5:2b` in a second PowerShell window, then click **Refresh local model status**. For portable Ollama, use `& "$env:LOCALAPPDATA\George\ollama-0.40.26\ollama.exe" pull qwen3.5:2b` instead.

## Use George

- In a blank Gmail draft, type `We saw cat in the garden.` and pause. Click the underline under **cat** to apply **a cat** or choose **Dismiss**. The first check may take longer while the model loads.
- The power button controls the current site. **Local suggestions** toggles only the model across enabled sites. **Model** defaults to `qwen3.5:2b`; pull `qwen3.5:4b` before switching to it.
- **George offline**: start the launcher above and check the extension ID. **Ollama offline**: check that Ollama is running. Harper keeps working either way.
- Press `Ctrl+C` to stop the launcher. To start at Windows sign-in, rerun the launcher command with `-Action Install` appended. Use `-Action Uninstall` to remove the shortcut.

George is a fork of [Harper](https://github.com/Automattic/harper). See the [repository license](LICENSE) and [extension license](packages/chrome-plugin/LICENSE).
