# George session handoff

**Next: review M8.4 before M9.** The offline `v2` training export is complete on `george/m8.4-export`. M8.3c is committed on `george/m8.3c-corpus` (`32a69f1817`), M8.3b on `george/m8.3b-corpus` (`798dc33f49`), M8.3a on `george/m8.3a-corpus` (`c411c3422a`). No custom model has been trained. After each milestone, update this line, the checklist, verified results, spend and outstanding risks. Use one branch per milestone and stop at each review checkpoint.

George runs Harper immediately and one local Ollama model for grammar and rewrites on Windows (RTX 4060 Laptop, 8 GB). Chrome calls the local server on `127.0.0.1:4747`. See [README.md](README.md) for setup, benchmarks and pilot commands. Never send drafts, personal emails or benchmark examples to DeepInfra.

## Completed and measured

- [x] M0–M5: Chrome, server, local grammar, benchmarks, settings, startup and branding. Writing tools include explanations, Fix All and four rewrite modes. Only Replace applies a rewrite.
- [x] M6–M7.6: Expanded evaluation, nine-model comparison, rewrite safeguards and optimized stock prompts. Signed-in app testing remains open.
- [x] M8.0–M8.2: Resumable generation, spending controls, validation, deduplication and independent AI review. Of 1,176 candidates, 486 failed automatic checks, 190 failed review and 500 passed. Formatting, TypeScript and 31 focused tests passed.

- [x] Teacher comparison before M8.3a: `pilot/index.ts <action> [qwen|deepseek-none|deepseek-low]`, one ledger and cap per teacher. GLM-5.3-Flash graded all 1,689 pairs blind. Yield (approved per candidate, weighted to the pilot mix): Qwen 49%, DeepSeek V4.1 Flash 1214 85% with reasoning off and 88% on low. Rejected in review: 129 of 690, 25 of 500 and 5 of 499. Biome, TypeScript and 33 pilot tests passed.

- [x] Stricter review and tone prompts: `pilot/index.ts grade <teacher>` has GLM-5.3-Flash then Qwen4-35B-A3B fill a checklist, and code decides the verdict. It rejected all 68 planted mistakes and 6 of 48 known-good pairs. New `formal`, `friendlier` and `shorter` prompts. `friendlier` review approval rose from 4 of 27 to 23 of 29, `formal` from 12 of 28 to 16 of 17. `run/deepseek-low/` holds 499 approved pairs (one `friendlier` slot open), with no near-duplicates against Qwen's 500 when checked before the 55 replacements. Biome, TypeScript and 39 pilot tests passed.

- [x] M8.3a: 5,000 approved pairs (939 re-reviewed pilot pairs, 4,061 new): 2,000 clean, 1,000 grammar, 556 wrong-word, 444 protected and 250 per rewrite mode. DeepSeek-low generates, GLM and Qwen4 independently check. SQLite integrity, both approvals for every exported row, exact export agreement, duplicate and benchmark checks, unchanged source ledger hashes, TypeScript, Biome and 49 focused tests passed. `just` was unavailable.

Review findings: a 56-pair sample and targeted checks exposed forced combinations of software and household tasks and some meaning changes. Withheld 588 technical pairs by topic as a precaution, plus nine individual exclusions. Separated topics, filled all 597 slots and inspected 32 replacements across all tasks. Weekdays appear in 333 of 5,000 outputs, only one among newly generated pairs. Repetitive openings and unnatural wording still need sampling; two reviewers are not ground truth. The 500 `deepseek-none` pilot pairs remain outside the corpus.

- [x] M8.3b: 15,000 cumulative approvals: 6,000 clean, 3,000 grammar, 1,667 wrong-word, 1,333 protected and 750 per rewrite mode. Of the 10,000 new approvals, 8,764 used DeepSeek-low and 1,236 were new tone pairs with reasoning off after repeated output truncation. Verified SQLite integrity, unchanged prior pairs and attempts, both reviewer decisions per exported pair, exact export agreement, quotas, provenance, duplicate and benchmark checks. TypeScript, Biome and 57 focused tests passed. `just` was unavailable.

M8.3b review: automatic checks rejected 1,118 duplicates. Reviewers rejected 682 examples for meaning changes, 400 of them `friendlier`. A 64-pair sample, targeted checks and replacement reviews led to 363 exclusions and replacements, including precautionary exclusions for possible captions, repetitive padding, generic role labels, dropped actors and changes from questions to commands. Reviewers still miss lost details. Of the new outputs, 137 begin “Each of the” and 132 begin “Would you mind”. These checks do not establish an error rate.

- [x] M8.3b offline safeguards: vary topics, actors and constructions across resumable batches, limit repeated openings, and require separate reviewer checks for actors, facts and intent. `corpus audit` flagged 271 existing pairs for inspection, not automatic removal. Some are harmless paraphrases. “Would you mind” starts 152 of 750 friendlier outputs. Ledger and export hashes unchanged; no new spend. Biome, TypeScript and 80 pilot tests passed. Reviewed all 271: keep 140 and replace 131 (45 shorter, 41 clearer, 34 formal, 10 friendlier and one possible caption). `corpus/review-15000.json` records decisions and reasons. The original ledger is preserved in `corpus/checkpoint-15000.sqlite`.

- [x] M8.3c: Retained 14,869 previous approvals and added 30,131 after replacing the 131 flagged pairs. Two small batches preceded scaling. DeepSeek generated 18,130 new clean or rewrite pairs with reasoning off and 12,001 corrections with low reasoning. SQLite integrity, exact ledger/export agreement, previous attempts and review decisions, both reviewers, provenance, quotas, duplicate and benchmark checks passed. Biome, TypeScript and 95 pilot tests passed. `just` was unavailable.

M8.3c review: automatic checks rejected 1,872 duplicates; reviewers rejected 3,056 pairs for meaning changes. Sample and targeted checks led to 1,208 additional exclusions and replacements, including 810 repetitive courtesy-only rewrites and a precautionary sweep for changing responsibility into assistance. All 140 remaining audit flags exactly match the prior reviewed keeps. No new approvals triggered those checks. Reviews can still miss lost details, unnatural phrasing and repeated constructions. “Would you mind” opens 211 outputs overall. Group related examples before splitting; do not interpret the audit as a measured accuracy rate.

- [x] M8.4: Exported 42,750 training and 2,250 validation conversations offline for $0. All 45,000 approved IDs occur once, with the runtime prompts, original approved text and source provenance. No overlap across 30,305 groups. Reversing source order reproduced every assignment. Verified both reviewers, file checksums, unchanged ledger, checkpoint, approved pairs and evaluation sources, TypeScript, Biome and 72 focused tests. `just` was unavailable.

Use `corpus/exports/v2/`, not `v1`. The first version linked 13,801 rows through shared words across unrelated topics. Tighter matching reduced the largest group to 2,269 training rows. Groups can still join broad topics or miss paraphrases. Validation is not a substitute for the independent benchmarks. Train only on `messages`, with loss on assistant text. Check the model's chat template and system-role support before training.

[Independent benchmark](packages/george-server/eval/independent-results.csv): strict `gemma4:e2b-it-qat` is the daily recommendation, not the server default (`qwen3.5:2b`). Gemma: 92.5% exact fixes, 4.2% false flags, 227 ms grammar and 160 ms rewrite medians under load, 1.5 GiB VRAM. `qwen3.5:4b-q8_0` had 29 useful rewrites and 3 meaning changes per 100 requests versus Gemma's 27 and 5.

## Resume safely

From the repo root, run `node --experimental-strip-types packages/george-server/pilot/index.ts corpus status` offline with Node 22.13+. Preserve the ignored `packages/george-server/pilot/run/` directory, including the original `state.json` pilot ledgers and all of `corpus/`. The corpus spending and review ledger is `corpus/ledger.sqlite`; `corpus/summary.json` reports exposure and `corpus/approved.jsonl` holds the 45,000 pairs. Preserve the verified `corpus/checkpoint-45000.sqlite` backup. Older checkpoints lack later spending. Do not rerun `corpus init`, `expand`, `scale` or the applied exclusion files. If absent, recover the original ledger before resuming. Never reset it to bypass a cap.

M8.3a has a separate $2 cap for generation and review combined. Recorded usage $1.407178786, unresolved reservations $0.477880320, total exposure $1.885059106. Keep all 65 reservations: one teacher transport failure and 64 Qwen4 requests interrupted by a shell timeout. `corpus build` spends money.

M8.3b has a separate $4 cap after attempt 2359. Recorded usage $3.736013084, unresolved reservations $0.012042240 for two teacher HTTP 500 responses, total exposure $3.748055324 ($0.00037481 per new approval). Preserve both reservations and the M8.3a ledger. M8.3c spending is separate.

M8.3c had a $12 cap after attempt 7593. Recorded usage $7.806563042 plus $0.003085824 reserved for one rewriter HTTP 500: $7.809648866 exposure, about $0.259 per 1,000 new approvals. This includes both paid samples, reviews, retries and replacements. Total M8.3a–c exposure $13.442763296 including all 68 unresolved reservations. Never release them without confirmation. `corpus sample` and `corpus build` are paid commands; the run is finished.

DeepInfra Qwen3 235B Instruct 2507 cost $0.03613 of the $1 pilot cap, with no unresolved charges. All DeepSeek pilot work cost $0.27333 of a separate $1 cap, with no unresolved charges: $0.00845 reasoning off, $0.07893 low, $0.04957 grading and $0.13638 reviewer testing. `generate` and `grade` spend money, as do the untracked scripts in `pilot/run/review/`. The pilot stops at 500 pairs. Estimates are not authorization: confirm scope and a spending cap before paid work. Recheck [teacher pricing](https://deepinfra.com/Qwen/Qwen3-235B-A22B-Instruct-2507/api).
`node --experimental-strip-types packages/george-server/pilot/index.ts corpus export` regenerates the expected split offline and verifies the existing version without overwriting it. Back up `train.jsonl`, `validation.jsonl` and `manifest.json` with the ledger. The export is ignored by Git. Initial cloud training estimate: $5–$25, excluding coding-assistant usage and electricity; no training spend authorized.

## Roadmap (M8 counts are cumulative)

- [x] M8.3a — Scaled storage, deduplication and independent review. Reached 5,000 and inspected samples including chat, fragments, technical text, contractions, protected facts and valid dialect variants.
- [x] M8.3b — Reached 15,000. Checked category balance, duplicates, false corrections, meaning changes and cost per approved pair.
- [x] M8.3c — Reached 45,000: 18,000 clean, 9,000 grammar, 5,000 wrong-word, 9,000 tone (2,250 per mode) and 4,000 protected.
- [x] M8.4 — Exported versioned conversational JSONL with provenance. Grouped similar examples before splitting training and validation; kept independent benchmarks untouched.
- [ ] M9 — Start small with LoRA or QLoRA on Gemma E2B, then Qwen 3.5 2B. Train each for both tasks. Try local hardware before renting a GPU.
- [ ] M10 — Blind-test against stock models. Targets: <2% false flags, >95% exact fixes, >90% useful rewrites where improvement is possible, zero meaning changes in safety tests, median grammar <500 ms, rewrite <1 s, VRAM <4 GB. Keep the stock winner if neither improves on it.
- [ ] M11 — Windows installer, model setup, updates, startup recovery and Chrome onboarding. Verify signed-in Gmail, Outlook, Slack, Discord and Google Docs, including undo and changed-sentence-only checks.
- [ ] M12 — Local-only personalization: dismissed suggestions, terminology, site preferences and optional “Sound like me” rewrites.

# Harper Docs Map for Agents

This repository’s documentation is plain Markdown in the top-level `docs` folder. The website turns it into pages.

Use `docs/sidebar.json` as the source of truth for documentation scope:
- The sidebar's order and grouping are defined in `docs/sidebar.json`.
- Route `/docs/...` maps to `docs/....md`.
- Docs are Markdown only: no HTML and no Svelte. `docs/contributors/website.md` explains the format.

If you are working on the Harper repository itself, please pay special attention to the `contributors/*` pages.
Importantly, all the tools available in this repository are available via `just`. To learn more, run `just --list`.
Whenever agents are done making changes, they should run `just format` before handing work back to the user.
If `just format` fails, you can use `just setup` to prepare the relevant dependencies.

Human coders should periodically review this file and manually migrate stable, human-facing guidance into the real documentation under `docs` so it is available outside agent workflows.
Agents should remind humans of this when possible.

## Rust Visibility

Keep items private by default. When an item needs to be visible outside its module, use plain `pub`. Never use restricted visibility such as `pub(super)`, `pub(crate)`, or `pub(in ...)`.

## Read First

1. `docs/sidebar.json`: Sidebar source of truth and canonical map of important docs routes. For Markdown authoring, read `docs/contributors/website.md`.
2. `docs/about.md`: High-level product overview, privacy model, versioning policy, and ecosystem context.
3. `docs/weir.md`: Weir rule language reference with syntax, expression types, and examples.
4. `docs/rules.md`: Live/generated rule catalog (rule names, defaults, and descriptions).
5. `docs/contributors/introduction.md`: Entry point for contributors and links to deeper contributor docs.
6. `./AGENT_POLICY.md`: Harper's policy on code generated by large language models. Agents MUST read this before making ANY changes.

## Core Documentation Directories

- `docs/about.md`
- `docs/weir.md`
- `docs/rules.md`
- `docs/integrations`
- `docs/harperjs`
- `docs/contributors`

## Route Prefix to File Prefix

- `/docs/about` -> `docs/about.md`
- `/docs/weir` -> `docs/weir.md`
- `/docs/rules` -> `docs/rules.md`
- `/docs/integrations/*` -> `docs/integrations/*.md`
- `/docs/harperjs/*` -> `docs/harperjs/*.md`
- `/docs/contributors/*` -> `docs/contributors/*.md`

## Files Listed in the Sidebar (Local)

- `docs/about.md`: High-level product overview, privacy model, versioning policy, and ecosystem context.
- `docs/weir.md`: Weir rule language reference with syntax, expression types, and examples. Very important if you're asked to write a Weir rule.
- `docs/rules.md`: Live/generated rule catalog (rule names, defaults, and descriptions).
- `docs/integrations/obsidian.md`: Obsidian plugin overview, privacy/value comparison, installation, and support links.
- `docs/integrations/chrome-extension.md`: End-user Chrome extension overview and install link.
- `docs/integrations/firefox-extension.md`: End-user Firefox extension overview and install link.
- `docs/integrations/wordpress.md`: Current WordPress guidance, including migration recommendation to Chrome extension and legacy plugin status.
- `docs/integrations/language-server.md`: `harper-ls` install methods, dictionaries, code actions, ignore comments, and full configuration reference.
- `docs/integrations/visual-studio-code.md`: VS Code extension install, command list, and settings reference.
- `docs/integrations/neovim.md`: Neovim setup using `harper-ls`, plus optional and common config tweaks.
- `docs/integrations/helix.md`: Helix setup using `harper-ls`, plus optional and common config tweaks.
- `docs/integrations/emacs.md`: Emacs setup using `harper-ls`, plus optional and common config tweaks.
- `docs/integrations/zed.md`: Zed extension entry point and link to canonical extension README.
- `docs/integrations/sublime-text.md`: Sublime Text setup with `harper-ls` and LSP package configuration.
- `docs/harperjs/introduction.md`: `harper.js` mission, package overview, and installation starting point.
- `docs/harperjs/linting.md`: Core `harper.js` lint workflow and linter usage patterns.
- `docs/harperjs/spans.md`: Explains span objects and how to use them to locate/handle lint ranges.
- `docs/harperjs/configurerules.md`: How to programmatically read and set `LintConfig` to enable/disable rules.
- `docs/harperjs/node.md`: Node.js-specific usage notes, especially `LocalLinter` vs `WorkerLinter`.
- `docs/harperjs/CDN.md`: Browser/CDN usage via unpkg and ESM import patterns.
- `docs/contributors/introduction.md`: Contributor onboarding overview and links to architecture/testing/rule-authoring docs.
- `docs/contributors/environment.md`: Local development environment setup across Rust, Node/pnpm, and optional Nix shell.
- `docs/contributors/committing.md`: Commit message conventions and commit hygiene requirements.
- `docs/contributors/architecture.md`: System architecture and roles of core components like `harper-core`, `harper-ls`, and `harper.js`.
- `docs/contributors/dictionary.md`: Process for adding or updating curated dictionary entries.
- `docs/contributors/testing-strategy.md`: Harper's risk-driven testing strategy, covering automated checks, production feedback, manual testing, and testability.
- `docs/contributors/author-a-rule.md`: Step-by-step workflow for implementing and testing new grammar rules.
- `docs/contributors/visual-studio-code.md`: How to run, debug, test, and package the VS Code extension locally.
- `docs/contributors/chrome-extension.md`: Internal architecture and local development notes for the browser extensions.
- `docs/contributors/desktop.md`: Placeholder for Harper Desktop contributor documentation.
- `docs/contributors/website.md`: What writewithharper.com takes from this repository (the docs, the editor and Weir Studio) and how to work on each.
- `docs/contributors/wordpress.md`: How to build and run the WordPress plugin locally.
- `docs/contributors/obsidian.md`: Obsidian-plugin contributor workflow and plugin-specific constraints.
- `docs/contributors/review.md`: PR reviewer playbook, including ways to fetch artifacts and test patches locally.
- `docs/contributors/local-stats.md`: Local stats logging model, `stats.txt` format, locations, and privacy behavior.
- `docs/contributors/brill.md`: Brief explanation of Harper’s Brill-tagging approach and further reading link.
- `docs/contributors/faq.md`: Contributor FAQ for conceptual distinctions (for example `Linter` vs `PatternLinter`).

## Generated Documentation

- `/docs/rules`: `docs/rules.md` holds the introduction. The table of rules is generated from `harper.js` when the docs are published.
- `/docs/harperjs/ref/*`: The `harper.js` API reference, generated by `packages/harper.js/docs.sh`.

## External Sidebar Targets (No Local Source File)

- `https://docs.rs/harper-core/latest/harper_core/`
- `/docs/harperjs/ref` (generated API reference target)

## Projects Contained in This Repository

- `harper-core`: The core grammar checking engine. This is a dependency to pretty much everything related to Harper.
- `harper-ls`: A Language Server compatible with a number of text editors, including Neovim, Zed, and Helix. See above linked documentation for more details.
- `harper-cli`: A command-line binary for debugging Harper's core engine and markup language support.
- `harper-comments`: Provides parsers for a number of programming languages to support linting their comments.
- `harper-wasm`: The WebAssembly build target that powers browser and JavaScript integrations such as `harper.js`.
- `packages/lint-framework`: A package containing the tooling necessary to read/write/highlight text on the web for the purpose of linting.
- `packages/components`: Shared Svelte component package used by web-facing packages.
- `packages/harper-editor`: Shared Svelte editor package used by web-facing packages and Harper Desktop.
- `packages/weir-studio`: Weir Studio, the browser app for writing and testing Weir rules. A build of it is attached to each release for the website.
- `packages/harper.js`: The JavaScript package that uses `harper-wasm` to lint text from websites or Node.js processes.
- `packages/chrome-plugin`: The Harper Chrome Extension - uses the `lint-framework`. Also support Firefox.
- `packages/obsidian-plugin`
- `packages/wordpress-plugin`
- `packages/vscode-plugin`: The Harper Visual Studio Code plugin. Uses `harper-ls`.
- `harper-desktop`: The Harper Desktop app. It is a Tauri v2 + SvelteKit SPA with an offline editor, settings UI, tray/service control, and native overlay highlighter.

There are of course projects in this repository not listed above. If relevant, feel free to poke around.

## Harper Desktop

Read the [Desktop contributor documentation](docs/contributors/desktop.md) for the app's architecture and its relationship to the Cargo workspace.

### Commands

- Use `pnpm` for frontend packages; `harper-desktop/package.json` pins `pnpm@10.10.0`.
- Dev app: `just dev-desktop` from repo root. It builds shared web packages, runs `cargo tauri dev`, and Tauri then runs `pnpm dev` on port `1420`.
- Start the highlighter process directly: `just dev-desktop-highlighter` from repo root.
- Frontend checks: `pnpm check` from `harper-desktop`.
- Frontend build only: `pnpm build` from `harper-desktop`.
- Full desktop checks: `just check-desktop` from repo root.
- Bundle builds match CI: `just build-desktop-linux` or `just build-desktop-macos`.
- `just build-desktop-linux` builds deb/rpm/appimage bundles.
- `just build-desktop-macos` builds app/dmg bundles.

### Architecture

- It is a SvelteKit SPA inside Tauri v2.
- SSR is disabled in `harper-desktop/src/routes/+layout.ts`.
- `harper-desktop/svelte.config.js` uses `adapter-static` with `fallback: "index.html"`.
- Main Rust entrypoint is `harper-desktop/src-tauri/src/main.rs`, which calls `harper_desktop_lib::run()`.
- CLI behavior is in `harper-desktop/src-tauri/src/lib.rs`: no subcommand runs the normal Tauri app; `highlighter` runs the native overlay highlighter.
- Tauri config lives in `harper-desktop/src-tauri/tauri.conf.json`.
- Tauri capabilities live in `harper-desktop/src-tauri/capabilities/default.json`.
- The main Svelte route is `harper-desktop/src/routes/+page.svelte`; it switches between the settings UI and editor UI.
- The editor UI lives in `harper-desktop/src/lib/EditorView.svelte` and uses workspace dependencies on `harper.js` and `harper-editor`.
- The settings UI lives under `harper-desktop/src/lib/settings/`.
- Rust uses local workspace dependencies from `harper-desktop/src-tauri/Cargo.toml`, including `harper-core` and `harper-dictionary-wordlist`.
- The Tauri app starts a tray/menu-bar controlled highlighter service on launch and can open editor/settings windows from the tray.
- Editor and settings windows hide on close instead of exiting; quit is handled through the tray menu.

### Highlighter Architecture

- The highlighter is Rust/egui/winit code under `harper-desktop/src-tauri/src/highlighter/`.
- `Highlighter` is the public entry point for the overlay system.
- `Window` owns native window/GPU plumbing.
- `WindowManager` owns the winit event loop, monitor windows, cursor hit-testing, and popup selection.
- `RenderState` owns highlight rendering, popup drawing, markdown rendering cache, and popup action dispatch.
- `RenderState` uses `ActionableLint` values from `harper-desktop/src-tauri/src/rect.rs`.
- `ActionableLint` stores lint geometry, the Harper `Lint`, and source text needed for suggestion application and popup actions.
- Suggestion popup actions currently include close, apply suggestion, ignore lint, add to dictionary, disable rule, and refresh config.
- Popup hover text is implemented in `RenderState` button helpers.
- The highlighter read interval is set in `run_highlighter()` with `with_read_interval(Duration::from_millis(16))`.

### OS Integration

- OS integration is behind `harper-desktop/src-tauri/src/os_broker.rs`.
- non-macOS currently uses `NoopBroker`.
- macOS highlighter focus handling depends on `MacBroker.last_focused`; clicking the overlay can make the highlighter process focused, so accessibility reads fall back to the last non-highlighter PID.
- macOS integrations are bundle-ID based and controlled by persisted `Integration` entries.
- Highlighter stdout is reserved for JSON-line IPC. Diagnostics in highlighter paths should use `eprintln!`, not `println!`.

### IPC And App State

- Tauri app state lives in `harper-desktop/src-tauri/src/config/mod.rs`.
- `Config` currently stores `mutable_dictionary: MutableDictionary`, `dialect: Dialect`, `ignored_lints: IgnoredLints`, `lint_config: FlatConfig`, and `integrations: Vec<Integration>`.
- `Config::new()` uses `MutableDictionary::new()`, `Dialect::American`, `IgnoredLints::new()`, `FlatConfig::new_curated()`, and curated default integrations.
- Config is persisted under the system config directory in a `harper-desktop` folder. Main settings are serialized to `config.json`; the mutable dictionary is stored separately as `dictionary.txt`.
- `Config::load_from_system()` loads the serialized config and then hydrates the mutable dictionary with the selected dialect.
- The Tauri app owns shared config as `Arc<Mutex<Config>>`.
- `run_tauri()` loads persisted config, creates `HighlighterService`, starts the highlighter service, and creates the tray/menu-bar UI.
- The highlighter process is spawned through `harper-desktop/src-tauri/src/highlighter_service/highlighter_process.rs`.
- IPC is implemented under `harper-desktop/src-tauri/src/communication/`.
- IPC uses newline-delimited JSON over child stdin/stdout.
- The Tauri app is the protocol server.
- The highlighter process is the protocol client.
- Protocol messages live in `harper-desktop/src-tauri/src/communication/message.rs`.
- Supported requests include `GetLintConfig`, `GetDictionary`, `GetDialect`, `GetIgnoredLints`, `GetIntegrations`, `SetLintConfig`, `IgnoreLint`, `AddToDictionary`, `AddIntegration`, `RemoveIntegration`, and `SetIntegrationEnabled`.
- Supported responses include `GetLintConfig`, `GetDictionary`, `GetDialect`, `GetIgnoredLints`, `GetIntegrations`, and `Ack`.
- `IgnoredLints` is transferred as whole serialized state and merged server-side.
- `AddToDictionary` sends only the word; Rust appends it with `DictWordMetadata::default()`.
- The highlighter uses a Tokio current-thread runtime to call async IPC client methods from synchronous UI callbacks.
- That runtime is bridge plumbing only; it is not used for linting or UI rendering.

### Dictionary And Linting Gotchas

- Keep dictionary construction centralized through `Config::dictionary_from_user_dictionary(user_dictionary: MutableDictionary) -> Arc<MergedDictionary>` and `Config::create_dictionary()`.
- Keep linter construction centralized through `Config::create_linter()`.
- The same merged dictionary source must be used for both `Document::new_markdown_default(text, &dictionary)` and `LintGroup::new_curated(dictionary, dialect)`.
- Do not use `Document::new_markdown_default_curated(text)` in the main highlighter lint callback when user dictionary words should suppress spelling lints.
- Harper spelling lint behavior depends on document token metadata, so a linter with the updated dictionary is not enough if the `Document` was built with the curated dictionary only.
- `RenderState` may still use curated document construction for localized source extraction where dictionary membership does not matter.

### Frontend Integration

- Tauri commands in `harper-desktop/src-tauri/src/lib.rs` include `get_lint_config`, `get_dialect`, `set_dialect`, `set_lint_config`, `get_dictionary`, `set_dictionary`, `ignore_lint`, `add_to_dictionary`, `get_integrations`, `add_integration`, `remove_integration`, and `set_integration_enabled`.
- JS helper lives in `harper-desktop/src/lib/client.ts`.
- JS helper class is named `Client` and exposes static methods for lint config, dialect, dictionary, ignored lints, dictionary additions, and integrations.
- `Client.ignoreLint(...)` uses Harper JS ignored-lints export data and invokes the Rust command.
- `Client.addToDictionary(word)` sends only the word to Rust.
- Vite's dev server must stay on port `1420`; `harper-desktop/vite.config.js` uses `strictPort: true` because Tauri expects that port.
- Vite intentionally ignores `src-tauri/**` during frontend file watching.

### Repo-Specific Gotchas

- CI installs `wasm-pack`, `tauri-cli`, and `cargo-hack` with `cargo binstall`, then runs the relevant root `just` task.
- Avoid mixing behavior fixes with structural refactors in the highlighter; popup/UI, IPC, dictionary behavior, config persistence, settings UI, and OS-coordinate fixes are easier to review separately.

### Known Review Findings

- On Windows, the broker divides lint and cursor coordinates by the scale of the foreground window's monitor, while each overlay window's bounds use its own monitor's scale. With monitors at different scales, highlights can be misplaced on monitors other than the foreground window's.
- macOS text range lookup may be wrong after emoji or other non-BMP characters. Harper spans are char-based, while macOS accessibility ranges are NSString/UTF-16 based. Convert spans before calling `AXBoundsForRangeParameterizedAttribute`.

## On Writing New Rules

When asked to write a new rule, keep these guidelines in mind:

- The user is almost always expecting you to write it to a file. Which file and where is up to you to find out.
- You should include at least 15 total tests, covering a wide variety of cases. Cover false-positives, false negatives, true positives, and if relevant, true negatives.
- You should run any and all tests to ensure that you do no break existing behavior and that your new rule runs the way you expect. At minimum, that means `just test-rust`. Make sure to check the snapshots for changes.
- After adding a new rule, update `harper-core/default_config.json` so it is enabled in the curated default config.
- Built-in Weir rules can be grouped by putting related `.weir` files in a directory under `harper-core/src/linting/weir_rules`; the directory name becomes the single public rule name.
- If the rule is related to a closed compound noun, see if you can just add an entry to the existing closed compound linter.

Unless you are specifically requested to write the rule in a specific way, choose the language (Rust or Weir) and methodology that fits the task.

ALWAYS run extensive bullet tests with `cargo run --bin harper-cli --release -- lint <TEXT>` to make sure the new rule isn't already covered by Harper.

## Workflow for Writing Weir Rules

1. Draft the core expression
- Encode the match with `expr main` using words, sequences, alternatives, filters, exceptions, POS tags, wildcards, or punctuation.
- Keep the expression minimal but precise; avoid overmatching.
- If a wordlist is needed, include it as its own expression, used with an expression reference.

2. Add rule metadata
- `let message`, `let description`, `let kind`, `let becomes` (and `let strategy` if needed).
- Use `strategy "Exact"` when casing must be normalized; otherwise default behavior or `MatchCase` as appropriate.

3. Add tests (required)
- Include at least 15 tests.
- Tests must cover: true positives, false positives, false negatives, and (if relevant) true negatives.
- Prefer a mix of casing, punctuation, whitespace, and nearby-token variations.

4. Sanity-check edge cases
- Ensure exceptions do not block valid matches.
- Ensure replacements are correct and not destructive.

5. Run the tests.
- Fix any issues that arise.

### Output Format

Write a Weir rule to a new file with a name of your choosing, including `expr main`, `let` fields, and tests. Make sure it has the extension `.weir`.

## Writing or Enhancing Rules in Rust

When a rule cannot be expressed in Weir—or when an existing Rust linter already covers the category—implement or extend it in `harper-core/src/linting/`:

- **Check existing subdirectories first:** Complex rules and rule families live in subdirectories under `harper-core/src/linting/`:
  - **Split-context `LintGroup`s** (e.g., `to_two_too/`, `plural_decades/`): Combine focused sub-linters in a `mod.rs` under one config setting when different contexts need distinct disambiguation logic. Add a new sub-linter file there rather than creating a standalone rule.
  - **Macro-generated rule families** (e.g., `compound_nouns/`): Generate distinct configurable rules from shared logic; extend those rather than duplicating boilerplate.
  - **Multi-way / mutually exclusive rules** (e.g., `oxford_commas/`): Group opposing style preferences under a single multi-way config setting.
- **`ExprLinter` (default for new standalone rules):** Matches token sequences using regex-like `Expr` combinators.
- **`Linter` (procedural fallback):** Implement directly only when matching logic cannot be expressed cleanly as an `Expr`.
- **Registration & testing:** Register new standalone rules or groups in `LintGroup::new_curated` and `harper-core/default_config.json`. Include at least 15 unit tests (true/false positives and negatives) and run `just test-rust` to check snapshots.

## Rust Coding & Zero-Allocation Guidelines

Linters run on every keystroke; avoid heap allocations in hot paths:

- **Avoid `.to_lower()` and `.to_string()`:** Calling `.to_lower()` allocates a new `Vec<char>`. Use the zero-allocation iterator methods on `CharStringExt` (`CharString` / `&[char]`) in `harper-core/src/char_string.rs`.
- **Put the token/slice on the left-hand side:** Invert standard comparisons so `CharString`/`&[char]` is the receiver (e.g., `chars.eq_str("their")` or `chars.eq_any_ignore_ascii_case_str(&["a", "an"])`).
- **Assume lowercase ASCII on the right-hand side:** Standard helpers (`.eq_str()`, `.eq_ch()`, `*_ignore_ascii_case_*`) only lowercase the left-hand side and `debug_assert!` that the right-hand side is already lowercase ASCII. Use `_lenient` variants (e.g., `.eq_str_lenient()`, `.eq_ch_lenient()`) when comparing dynamic slices.
- **Shortened helpers are case-insensitive:** Common short-named methods (`.eq_ch()`, `.eq_str()`, `.get_ch()`, `.get_str()`) across `char_string.rs`, `token_string_ext.rs`, `token.rs`, and `linting/lint.rs` are case-insensitive—document this explicitly if adding or updating them.
- **Add missing permutations on demand:** `CharStringExt` only implements `_str`, `_chars`, `_any_`, and `_lenient` variants as needed. Add missing zero-allocation variants there when required.

## Tips

Before finishing your turn, run `just format` or `cargo fmt` if you have made any changes. This can help diffs if a human decides to make a commit.

Try to write in a functional style. Minimize adding state whenever it is possible while also respecting the user's query. If additional state is necessary, please centralize it to increase visibility.


## On Simple Diffs

When writing code for any purpose, it is best to keep the final diff as simple as possible.
Characteristics of simple diffs include:

- Fewer individual 'hunks' of changes. That is, continuous blocks of text that might interact with each other. Each additional hunk may attend to all other hunks, so the complexity grows quadratically as more hunks are added to the diff.
- Clearly labeled functions and structs.
- No unnecessary changes outside of what is strictly required to complete the task.
- Never include comments ever, for any reason. Your code should speak for itself.
