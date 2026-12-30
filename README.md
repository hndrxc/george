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
- When a paragraph has several suggestions, place the cursor in it and click **Fix all** to apply the first suggestion for each non-overlapping issue. This edits the paragraph immediately.
- For a rewrite, select up to 1,600 characters in an editable field, click the green **G**, and pick **More formal**, **Friendlier**, **Shorter**, or **Clearer**. Compare the preview with the original. **Copy** leaves the draft alone, **Try again** asks for another version, and only **Replace** changes the selection. Press **Esc** to close. Check names, facts and dates before replacing; the automatic checks are not foolproof.
- The power button controls the current site. **Local suggestions** toggles only the model across enabled sites. **Model** defaults to `qwen3.5:2b`; pull `qwen3.5:4b` before switching to it.
- **George offline**: start the launcher above and check the extension ID. **Ollama offline**: check that Ollama is running. Harper keeps working either way.
- Press `Ctrl+C` to stop the launcher. To start at Windows sign-in, rerun the launcher command with `-Action Install` appended. Use `-Action Uninstall` to remove the shortcut.

## Compare local models

With Ollama running and both Qwen models installed, run `node --experimental-strip-types packages/george-server/eval/compare.ts --writing` from the repository root. Pause local suggestions and close other GPU workloads first. Each model runs sequentially and is unloaded after its turn. The benchmark sends only bundled examples to local Ollama; it prints JSON summaries and case IDs, never drafts or model responses.

Add `--models alternatives` to test the seven candidates below instead of the two defaults, `--models all` for all nine, or `--models TAG` for a single benchmark model. Install the selected models first with `ollama pull TAG`. These options don't change the extension's model.

- `qwen3:4b-instruct`, `ministral-3:3b`, `granite4.1:3b`, `phi4-mini:3.8b`
- `gemma4:e2b-it-qat`, `qwen3.5:4b-q8_0`, `gemma4:e4b-it-qat`

Without `--writing`, the benchmark checks 36 clean examples and 24 errors. `--writing` also measures false flags on [84 held-out sentences from public GSA email bulletins](packages/george-server/eval/publicMail.ts), [24 tone requests](packages/george-server/eval/rewrites.ts) and [12 fact-preservation challenges](packages/george-server/eval/stress.ts). Public newsletters aren't a sample of your own writing.

`exact` counts reference corrections, not every valid alternative. `meetsTargets` checks fewer than 2% false flags and median warm checks under 500 ms, with no failed requests. Failed requests are excluded from latency and false-flag rates and set a nonzero exit status. `vramMiB` is Ollama's resident GPU allocation after warmup, not peak system use.

`offered` means a rewrite passed the filters, not that it improved the text. `outcomes` lists case IDs by first decision: unchanged, incomplete, whitespace, not shorter, wrapper, protected content or formatting, names, dates, quantities, or inference failure. A name mismatch can also mean a capitalized word was mistaken for a name. Compare rewrites for tone and meaning separately.

[Download the nine-model results](packages/george-server/eval/results.csv). This is one run per model on a Windows RTX 4060 Laptop GPU (8 GB), Ollama 0.40.26, 2,048-token context, temperature zero, no thinking. Models ran one at a time. Mail timings cover the held-out sentences; rewrite timings cover all 24 standard requests, including rejections. GPU allocation comes from Ollama, not the download size.

The `useful` and `meaning_changed` counts come from a separate, model-blind AI review of the synthetic previews, not the command or a human study. Identical answers to the same prompt were graded once. Useful means a clear improvement in the requested direction without changing meaning. Changes to conditions, deadlines, certainty or commitments count against meaning even if all names and numbers survived. A rejected rewrite counts toward neither category.

George is a fork of [Harper](https://github.com/Automattic/harper). See the [repository license](LICENSE) and [extension license](packages/chrome-plugin/LICENSE).
