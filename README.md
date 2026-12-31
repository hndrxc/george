# George

George checks English as you type in Chrome. [Harper](https://github.com/Automattic/harper) catches errors immediately. An optional local Qwen or Gemma model checks sentences after you pause. George sends text only to your own machine.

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
- The power button controls the current site. If George is paused in Outlook for work, turn it on there. **Local suggestions** toggles only the model across enabled sites.
- **Model** picks one local model for both grammar and rewrites. Choose `qwen3.5:2b`, `qwen3.5:4b`, `qwen3.5:4b-q8_0` or `gemma4:e2b-it-qat`. Install it first with `ollama pull TAG`. Chrome remembers your choice. **Server default** uses `qwen3.5:2b` unless you set `$env:GEORGE_MODEL = 'qwen3.5:4b-q8_0'` (or another local tag) before starting the launcher.
- **George offline**: start the launcher above and check the extension ID. **Ollama offline**: check that Ollama is running. Harper keeps working either way.
- Press `Ctrl+C` to stop the launcher. To start at Windows sign-in, rerun the launcher command with `-Action Install` appended. Use `-Action Uninstall` to remove the shortcut.

## Compare local models

With Ollama running and both Qwen models installed, run `node --experimental-strip-types packages/george-server/eval/compare.ts --writing` from the repository root. Pause local suggestions and close other GPU workloads first. Each model runs sequentially and is unloaded after its turn. The benchmark sends only bundled examples to local Ollama; it prints JSON summaries and case IDs, never drafts or model responses.

Add `--models alternatives` to test the seven candidates below instead of the two defaults, `--models all` for all nine, or `--models TAG` for a single benchmark model. Install the selected models first with `ollama pull TAG`. These options don't change the extension's model.

- `qwen3:4b-instruct`, `ministral-3:3b`, `granite4.1:3b`, `phi4-mini:3.8b`
- `gemma4:e2b-it-qat`, `qwen3.5:4b-q8_0`, `gemma4:e4b-it-qat`

Without `--writing`, the benchmark checks 36 clean examples and 24 errors. `--writing` also measures false flags on [84 held-out sentences from public GSA email bulletins](packages/george-server/eval/publicMail.ts), [24 tone requests](packages/george-server/eval/rewrites.ts) and [12 fact-preservation challenges](packages/george-server/eval/stress.ts). Public newsletters aren't a sample of your own writing.

`exact` counts reference corrections, not every valid alternative. `meetsTargets` checks fewer than 2% false flags and median warm checks under 500 ms, with no failed requests. Failed requests are excluded from latency and false-flag rates and set a nonzero exit status. `vramMiB` is Ollama's resident GPU allocation after warmup, not peak system use.

Use `--rewrites-only` instead of `--writing` to rerun just the 36 tone and fact-preservation cases after warmup. `offered` means a rewrite passed the filters, not that it improved the text. `outcomes` lists case IDs by first decision: unchanged, incomplete, whitespace, not shorter, wrapper, protected content or formatting, names, dates, quantities, meaning, or inference failure.

George can read a single quoted response or a JSON object containing only `TEXT`. It checks the decoded suggestion, not the wrapper. `meaning` flags possible changes to constraints such as negations, deadlines and commitments. These checks can miss subtle changes or reject valid rewrites. Review each preview before replacing the selection.

[Compare the new rewrite checks with the original results](packages/george-server/eval/rewrite-results.csv). To rerun just the rewrite cases, use `--models all --rewrites-only`. The nine models returned the same 324 raw answers as before. The new checks recovered 55 useful previews but blocked five previously useful ones. Previews judged to change meaning fell from 28 to 10. These examples helped refine the checks, so the comparison is not an independent test.

[Download the original nine-model results](packages/george-server/eval/results.csv). This is one run per model on a Windows RTX 4060 Laptop GPU (8 GB), Ollama 0.40.26, 2,048-token context, temperature zero, no thinking. Models ran one at a time. Mail timings cover the held-out sentences; rewrite timings cover all 24 standard requests, including rejections. GPU allocation comes from Ollama, not the download size.

The `useful` and `meaning_changed` counts come from a separate, model-blind AI review of the synthetic previews, not the command or a human study. Identical answers to the same prompt were graded once. Useful means a clear improvement in the requested direction without changing meaning. Changes to conditions, deadlines, certainty or commitments count against meaning even if all names and numbers survived. A rejected rewrite counts toward neither category.

### Independent comparison

Run `node --experimental-strip-types packages/george-server/eval/compare.ts --models gemma4:e2b-it-qat --independent --prompt strict` to test Gemma as used by George. For Qwen, change the model tag and omit `--prompt`. The benchmark defaults to `stock` for historical comparisons. Choose `--prompt stock`, `strict` or `minimal` for grammar experiments; `--grammar-only` skips rewrites. These flags never change your Chrome settings.

[Independent results](packages/george-server/eval/independent-results.csv) cover 400 clean synthetic sentences, [100 real public email sentences](packages/george-server/eval/bulletins.ts), 200 errors and 100 rewrite requests. The public emails are from the U.S. Census Bureau and Social Security Administration, not personal inboxes. `clean` and `flags` include the public subset. Two automated reviewers graded anonymous previews, with disagreements adjudicated before matching results to models. Each model's rewrite results appear once because the grammar prompt doesn't affect rewrites.

We selected Gemma's strict prompt on the older development examples. On the independent set it reduced clean flags from 34 to 21 and raised exact fixes from 181 to 185, gaining six fixes and losing two. Qwen 4B Q8 had fewer flags on the public emails alone and the fewest meaning changes in rewrites. None met the 2% clean-flag target.

The separate latency comparison used the same 60 development checks and 24 rewrite requests with and without automated typing across five local Chromium tabs. These warm timings on the RTX 4060 Laptop GPU exclude startup and the typing delay. They are not measurements from signed-in apps.

## Synthetic data pilot

This optional developer tool is separate from George. **Only `generate`, `grade`, `corpus sample` and `corpus build` make paid requests.** The teacher receives synthetic writing instructions. The reviewers receive synthetic pairs, never browser drafts, personal mail or evaluation examples. The optional second argument for the 500-pair pilot picks the teacher: `qwen` (default), `deepseek-none` or `deepseek-low`. Each has its own ledger folder (`run/` for `qwen`, `run/<teacher>/` otherwise) and cap ($1, $0.15 or $0.45). Run from `packages/george-server` in PowerShell with Node 22.13+:

```powershell
node --experimental-strip-types pilot/index.ts status
node --experimental-strip-types pilot/index.ts generate
node --experimental-strip-types pilot/index.ts generate deepseek-low
```

Set `DEEPINFRA_API_KEY` in the generation shell only. Keep it out of the repo. The pilot stops at 500 accepted or pending pairs, not a full training run. Every attempt, including a retry, reserves the maximum charge against that teacher's budget before dispatch. Check the current rates before use: the tool assumes $0.09 per million input tokens and $0.55 per million output tokens for Qwen, and $0.098 per million input tokens and $0.294 per million output tokens for DeepSeek. Confirmed usage replaces each reservation; an uncertain request keeps its full reservation. This is a local spending limit for this pilot, not a provider account limit.

Keep the ignored `pilot/run/` directory intact, especially `state.json`. Rerun `generate` to resume. If interrupted, check the PID in `run/lock` and remove only that lock once the process has exited. `status` rebuilds the exports from the ledger without calling the teacher.

Review every pair in `pilot/run/pending.jsonl` independently. Check grammar labels, realistic wording, factual fidelity and requested tone. Put one decision per pending ID in `pilot/run/verdicts.json`, for example `{"<id>":"approve","<other-id>":"meaning"}`. Use `incorrect`, `ambiguous`, `meaning`, `style`, `duplicate` or `unsafe` to reject a pair. Run `node --experimental-strip-types pilot/index.ts review` to apply the complete set offline. Only approved rows enter `approved.jsonl`. `summary.json` reports usage, unresolved charges, rejections and category shortfalls. To replace rejected rows, run `generate` again and review just the new batch.

`grade` uses GLM-5.3-Flash to check each pending pair, then Qwen4-35B-A3B checks the pairs GLM approved, with per-folder caps of $0.10 and $0.15. It writes `verdicts.json` for `review` and keeps its checks and spending in `grades.json`; edit `verdicts.json` before `review` if needed.

### Corpus checkpoints

Run `node --experimental-strip-types pilot/index.ts corpus status` offline to rebuild `pilot/run/corpus/summary.json` and `approved.jsonl`. Keep the entire `corpus/` directory, including `ledger.sqlite`. If the ledger is missing, restore it from backup. Never reinitialize to resume.

- `corpus init` is for first use only. It imports approved Qwen and DeepSeek-low examples from the pilot ledgers, checks both sides for duplicates and benchmark overlap, and queues them for fresh review. The originals stay untouched.
- `corpus build` starts or resumes the paid run. DeepSeek uses low reasoning for clean and correction pairs and reasoning off for tone rewrites. The ledger records the source for each pair. Both reviewers must approve each pair. Generation, review, retries and unresolved reservations share a $2 limit for the first 5,000 pairs, separate from the pilots. Check current [DeepSeek](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash-1214/api), [GLM](https://deepinfra.com/zai-org/GLM-5.3-Flash/api) and [Qwen4](https://deepinfra.com/Qwen/Qwen4-35B-A3B/api) prices before starting. If interrupted, check the PID in `corpus/lock` before removing a stale lock.
- After reviewing the 5,000-pair checkpoint and confirming the next budget, run `corpus expand` once offline. It keeps the first checkpoint and its reservations intact. Run `corpus build` to add 10,000 approvals under a separate $4 cap. Resume with `build`, never `init` or `expand`. The summary separates current spending from previous exposure and shows the cost per new approval.
- `node --experimental-strip-types pilot/index.ts corpus audit` reads approved pairs offline without changing the ledger or exports. It reports common three-word openings on each side, overall and by task, plus counts and sample IDs for pairs flagged by the current generation checks. Look up IDs in `approved.jsonl`. A flag is a prompt for review, not proof of an error.
- New generation limits a repeated opening to 2% of its task and 0.5% of the corpus, with minimum allowances of four and eight respectively. Pending examples count until rejected. It also screens for repetitive padding and friendlier rewrites that only insert courtesy words. These filters do not remove earlier approvals. For rewrites, both reviewers must independently confirm that actors, facts and intent are preserved; uncertainty fails review. If a reviewer repeatedly returns a malformed list, it reviews smaller groups under the same cap.
- At 15,000, back up the ledger and review all flagged IDs. Save `corpus/review-15000.json` as `{"<id>":{"decision":"keep","reason":"..."}}`, using `exclude` for pairs to replace. After budget approval, `corpus scale` applies the decisions offline and opens the 45,000 checkpoint once. The separate $12 limit includes the sample, replacements, retries and both reviewers.
- `corpus sample` spends from that same limit. It generates up to five batches per task and reviews them. Inspect the results before using `corpus build` to continue. At this stage, clean examples and rewrites use DeepSeek without reasoning, corrections use low reasoning. Resume with `build`, never `scale`.
- To remove bad approvals from the current checkpoint, put a JSON object mapping each approved ID to its rejection reason in `corpus/exclusions.json` for 5,000 or `corpus/exclusions-<target>.json` for later checkpoints, then run `corpus exclude` offline. Run `corpus build` to fill the gaps.

### Offline training export

From `packages/george-server`, run `node --experimental-strip-types pilot/index.ts corpus export` after the 45,000-pair checkpoint. No API key, model, or network access is needed. The command reads the ledger, checks both approvals and the generation source, and rejects duplicates or overlap with the evaluation sets. It does not train a model.

Use `pilot/run/corpus/exports/v2/`, which contains `train.jsonl`, `validation.jsonl` and `manifest.json`. The earlier `v1` split grouped unrelated topics together. Back up this ignored directory with the ledger. A rerun verifies the same version without overwriting it. If a file is damaged, restore it from backup. Keep a new version for changes to the corpus, prompts or split.

- Each line contains `messages` in system, user, assistant order. Train on `messages` only. Proofreading uses George's strict prompt with empty `PREVIOUS`; rewrites use their runtime tone prompt. The assistant response is the approved text, unchanged for clean examples.
- `id`, `task`, `group`, `version` and `provenance` are metadata, not model input. Provenance records the source, teacher, reasoning setting and, when available, ledger attempt, style and batch seed. The manifest lists both reviewers, per-task counts and SHA-256 checksums.
- The validation target is 5% by task. Before splitting, the exporter links similar inputs and outputs across tasks, including masked names and numbers, shared content words and phrases. Connected groups stay together, including indirect matches. This limits lexical leakage but cannot identify every paraphrase. Independent benchmarks remain separate.

George is a fork of [Harper](https://github.com/Automattic/harper). See the [repository license](LICENSE) and [extension license](packages/chrome-plugin/LICENSE).
