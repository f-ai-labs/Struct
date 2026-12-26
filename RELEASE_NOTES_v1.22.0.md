# Neo v1.22.0 — Release Notes

**Release:** v1.22.0
**Range:** `Release_v1.17.0..HEAD` (66 commits)
**Generated:** 2026-12-26T20:21:20.476Z

This file is generated from Git history and changed-file metadata. Run `npm run release:notes -- <version>` to regenerate it.

## Added

- Addition and changes : Reusing the defailt composer text input area inside the chatthread.tsx (`b7d9507`)
- Changes and Addition : Added the ability to connect with other users and make groups or teams with the agent inside the groups automatically (`ba4b42d`)
- Addition and changes : Added a script that makes components into preview files for testing (`e6e30cd`)
- Changes and addition : Org listing changed (`7e31420`)
- Addition: Benchmark methods added for emulation of situations (`8af0d46`)
- Addition : More automated checks (`ad170fc`)
- Addition : Added MessageQueues/Seperate background selector for the textinput in the main chat interface (`6caf134`)
- Addition : Token and request calling compaction ( basically as efficient as we can get with token and request conservation) benchmarks show a 50% drop in usage cost from previous versions of struct (`ddff9d6`)
- Additions : Test.ts and Test.tsx files will be used to test out components or functions before deployment, Functions added for / and @ in the promptbar (`54cf2e9`)
- Ui Additions and a few more tools added (`db0e2c5`)
- Changes : OLLAMA runtime uses less vram and that can be changed by changing the ctx window size in the ai providers section (`32ca221`)
- Changes : Addition of a more dynamic background color selection without obscuring any other colors for things such as the texts, buttons and such (`d93fd0b`)
- Changes : SettingsPanel UI revisions and more features added for a better control and customization (`78a9ff2`)
- Changes : A better and more organized hierarchial navbar inside the media editor/ seperate Agent dock added (`6ce8e38`)
- Changes : Users can now add their own api keys from image or video models instead of having to rely on higgsfield apis/Few ui changes inside the media editor (`7b6f209`)
- Mediaeditor inside for agentic workflows regarding video and image generations (`e10e6cc`)
- Chanes : UI changes inside the VNC viewer/Fallback code added for screenshots for agent swarm code( if an agent cant process images it will refuse to screenshot which prevents premature task end) (`18d529f`)
- Auto installs ollamaruntimes in workstations that dont have it for instant localmodel usage (`72fae8c`)
- Addition : Agent swarms and Orchestration (`4de2443`)
- Addition : self-contained bridge that the agent can use for more clarity. everything from screenshots, mouse clicks, and other functions. (`af60098`)
- Preview addition of the create your own plugin feature (`93450f7`)
- Add LICENSE file (`43f9b5e`)
- FreeCad plugin addition (`78a1513`)

## Improvements

- UI changes inside the plugins tab (`2ebd862`)
- Different port for preview:ui (`9883527`)
- Changes and deletions : Seasonal themes depercated (`8534977`)
- UI revisions inside the plugins section (`36c9599`)
- Monaco editor as the New Inbuilt IDE (`f5dc0db`)
- FEw ui changes (`44d9250`)
- UI changes inside the daashboard panel (`b99221b`)
- Few ui changes (`732dd38`)

## Fixes

- FEw ui fixes and reorganization inside the teams tab (`c664e10`)
- FEw ui additions and fixes in the left railbar/sidebar (`ae99594`)
- Few ui fixes and added a better organized twek in the chathistorysidebar (`e04b0fc`)
- Added UI fixes plus a remainder for the mobile release of struct (`160e856`)
- Addition/CHanges : Addition of more fallback functions in the main processess since we had a huge bug in the windows and macos versions (`a2f4c9b`)
- Debugs : Idle ram usage hopefully lowered down for slower devices (`8cc6234`)
- Debugs : Es lint errors stashed and removed (`48eee19`)
- Changes : FIxes to the add_files and the transcribing animation inside the ai-prompt-composer.tsx. THe texts inside the animations tended to spill out the pills (`044423a`)
- Additions and fixes into agent swarms, subagents, VNC viewer for users to see agent swarm activities (`822c8af`)
- Few ui changes and  agentic activity indicator hierarchy fixes (`ba27a24`)
- Voice transcribing added/Ui fixes inside the brandmarks for each provider (`e48d4e8`)
- Few ai fixes and an addition of a more informative ctx window (`9bd2a96`)
- UI fixes and addition of a new icon under every chat based on each provider (`e3ab452`)
- Fixes to the auto updater download module (`de8f95c`)
- Few ui fixes (`daa4939`)
- Addition : X11input.py bugs fixes (`8e50160`)
- FEw ui fixes, Added a qna tool for agents to ask users if they are unsure (`21ef6a1`)
- Few ui changes and hierachy fixes inside the gguf huggingface localmodels feature (`f19d5e1`)
- FIxes : Few ui tweaks inside the settingspanel.tsx and plugins.tsx. and demo build outputs added (`60789a3`)
- Fixes to the freecad plugin (`ab02562`)

## Documentation & maintenance

- Update license section for end-user terms reference (`b490945`)
- Remove End User License Agreement (EULA) content (`d2ef20a`)
- Update license information from Struct to MIT (`5af86d7`)
- Comment out video element in README (`d563e17`)

## Other changes

- POS listing of old org name changed to the new one (`9307b0c`)
- Changes : Org listing chanage (`e823a1a`)
- Org renames (`3ec908c`)
- Changes : commented small undefined things (`7aeb275`)
- IDE SCRAP (`163b404`)
- Changes to the css inside the pills and the model choosing card in the promptbar (`b55e17a`)
- One little thing killing the entire github actions (`a9ebfef`)
- little tweak (`d73e629`)
- . (`0bbf945`)
- Llama.cpp models update (`540cd33`)
- Version bumping (`609bb92`)

## Changed files

- `.github/workflows/platform-builds.yml`
- `.github/workflows/repository-audit.yml`
- `.github/workflows/verify.yml`
- `.gitignore`
- `ASSET_PROVENANCE.md`
- `EULA.md`
- `LICENSE`
- `PRIVACYPOLICY.MD`
- `README.md`
- `RELEASE_NOTES_v1.17.0.md`
- `RELEASE_NOTES_v1.18.0.md`
- `RELEASE_NOTES_v1.19.0.md`
- `RELEASE_NOTES_v1.20.0.md`
- `RELEASE_NOTES_v1.21.0.md`
- `SECURITY.md`
- `TERMSOFUSE.md`
- `TestProduct.FCStd`
- `TestProduct1.FCStd`
- `audit-all.cjs`
- `audit-detail.cjs`
- `benchmark.html`
- `check_auth.ps1`
- `check_settings.bat`
- `compiler-audit.cjs`
- `compiler-summary.cjs`
- `components/BlurText.preview.tsx`
- `components/BlurText.tsx`
- `components/BrandMark.preview.tsx`
- `components/BrandMark.tsx`
- `components/CallChip.preview.tsx`
- `components/CallChip.tsx`
- `components/ChatHistorySidebar.tsx`
- `components/ErrorTab.preview.tsx`
- `components/ErrorTab.tsx`
- `components/InfoPanel.tsx`
- `components/LocalModels.tsx`
- `components/PrivacyPolicy.tsx`
- `components/PromptBar.tsx`
- `components/RateNotification.tsx`
- `components/StarBorder.preview.tsx`
- `components/Tab2.tsx`
- `components/TextType.preview.tsx`
- `components/ThinkingIndicator.preview.tsx`
- `components/ThinkingIndicator.tsx`
- `components/UpdateNotification.preview.tsx`
- `components/UpdateNotification.tsx`
- `components/plugins.tsx`
- `csrun.cjs`
- `discord_screenshot.png`
- `electron/computerUse.cjs`
- `electron/computerUseAtspi.py`
- `electron/computerUseInput.py`
- `electron/freecad-mcp.cjs`
- `electron/freecad.cjs`
- `electron/llamacpp.cjs`
- `electron/main.cjs`
- `electron/mcpScan.cjs`
- `electron/vnc.cjs`
- `electron/x11Input.py`
- `eslint.config.js`
- `fix-app.ps1`
- `gitdiff.cjs`
- `licenses/freecad-mcp-MIT.txt`
- `list-problems.cjs`
- `package-lock.json`
- `package.json`
- `preview.html`
- `report-problems.cjs`
- `scripts/build-freecad.mjs`
- `scripts/desktop-build.mjs`
- `scripts/electron-dev.mjs`
- `scripts/full-repo-validation.mjs`
- `scripts/generate-icons.mjs`
- `scripts/generate-release-notes.mjs`
- `scripts/notify/.env.example`
- `scripts/notify/.gitignore`
- `scripts/notify/README.md`
- `scripts/notify/emails/README.md`
- `scripts/notify/emails/org-rename.html`
- `scripts/notify/emails/org-rename.txt`
- `scripts/notify/emails/windows-bug-alert.html`
- `scripts/notify/emails/windows-bug-alert.txt`
- `scripts/notify/recipients.example.csv`
- `scripts/notify/send-email.mjs`
- `scripts/notify/windows-bug-alert.md`
- `scripts/preview-component.mjs`
- `scripts/repo-audit-100.mjs`
- `scripts/smoke-launch.mjs`
- `src/3rdptycomponent/FaultyTerminal.tsx`
- `src/App.tsx`
- `src/DesktopWindow.tsx`
- `src/agentBrand.ts`
- `src/agentic.ts`
- `src/aiMedia.ts`
- `src/assets/images/fd.webp`
- `src/assets/images/freecadbanner.png`
- `src/assets/images/gitbanner.png`
- `src/assets/images/gmailbanner.png`
- `src/assets/images/higgs.svg`
- `src/assets/images/higgs.webp`
- `src/assets/images/higgsbanner.webp`
- `src/assets/images/spotbanner.jpg`
- `src/benchmark/BenchmarkApp.tsx`
- `src/benchmark/benchmarkEngine.ts`
- `src/benchmark/main.tsx`
- `src/brandIcons.ts`
- `src/canvasjs-react-charts.d.ts`
- `src/components/AccountActivityGraph.tsx`
- `src/components/AccountSection.tsx`
- `src/components/AgentGate.preview.tsx`
- `src/components/AgentGate.tsx`
- `src/components/AgentRelay.preview.tsx`
- `src/components/AgentRelay.tsx`
- `src/components/AgenticActivity.preview.tsx`
- `src/components/AgenticActivity.tsx`
- `src/components/BrowserPreview.tsx`
- `src/components/LoginModal.tsx`
- `src/components/Markdown.preview.tsx`
- `src/components/Markdown.tsx`
- `src/components/MediaEditor.tsx`
- `src/components/PermissionMenu.tsx`
- `src/components/ReasoningPanel.tsx`
- `src/components/SettingsPanel.tsx`
- `src/components/TrimRange.tsx`
- `src/components/VirtualDesktopViewer.tsx`
- `src/components/VncView.tsx`
- `src/components/promot.preview.tsx`
- `src/components/promot.tsx`
- `src/components/seasonal/SeasonalEffects.tsx`
- `src/components/ui/ai-prompt-composer.preview.tsx`
- `src/components/ui/ai-prompt-composer.tsx`
- `src/components/ui/c-message-3-utils/bubble.tsx`
- `src/components/ui/c-message-3-utils/message.tsx`
- `src/components/ui/interactive-llm-token-context-window-visualizer.tsx`
- `src/components/ui/matte-scrub-slider.tsx`
- `src/components/ui/slider-number-flow.tsx`
- `src/contextLimits.ts`
- `src/diff.ts`
- `src/editor.css`
- `src/errorContext.tsx`
- `src/freecad.ts`
- `src/gmail.ts`
- `src/higgsfield.ts`
- `src/historyCompaction.ts`
- `src/index.css`
- `src/lib/attachments.ts`
- `src/lib/auth.ts`
- `src/lib/byok.ts`
- `src/lib/chatActivity.ts`
- `src/lib/cloudSync.ts`
- `src/lib/deepLink.ts`
- `src/lib/pluginBootstrap.ts`
- `src/lib/pluginCloud.ts`
- `src/lib/ratePrompt.ts`
- `src/lib/supabase.ts`
- `src/lib/updateCheck.ts`
- `src/llamacpp.ts`
- `src/localModels.ts`
- `src/locales/de.json`
- `src/locales/en.json`
- `src/locales/es.json`
- `src/locales/fr.json`
- `src/locales/hi.json`
- `src/locales/ja.json`
- `src/locales/ko.json`
- `src/locales/pt.json`
- `src/locales/ru.json`
- `src/locales/zh.json`
- `src/main.tsx`
- `src/mcp.ts`
- `src/mediaEditorState.ts`
- `src/modelCatalog.ts`
- `src/novnc.d.ts`
- `src/permissions.ts`
- `src/preview/PreviewShell.tsx`
- `src/preview/README.md`
- `src/preview/main.tsx`
- `src/projectIndex.ts`
- `src/providerConnection.ts`
- `src/providers.ts`
- `src/serverManager.ts`
- `src/speech.ts`
- `src/store.ts`
- `src/swarm.ts`
- `src/teamTabs/agentinteg.tsx`
- `src/teamTabs/assis.ts`
- `src/teamTabs/chatthread.tsx`
- `src/teamTabs/collaborativetab.tsx`
- `src/teamTabs/userprofile.tsx`
- `src/themes/registry.ts`
- `src/themes/seasonal/README.md`
- `src/themes/seasonal/christmas/config.ts`
- `src/themes/seasonal/christmas/theme.css`
- `src/themes/seasonal/fall/FallEffects.tsx`
- `src/themes/seasonal/fall/config.ts`
- `src/themes/seasonal/fall/theme.css`
- `src/themes/seasonal/halloween/HalloweenEffects.tsx`
- `src/themes/seasonal/halloween/config.ts`
- `src/themes/seasonal/halloween/theme.css`
- `src/themes/seasonal/shared/FallingLeaves.tsx`
- `src/themes/seasonal/shared/RisingMotes.tsx`
- `src/themes/seasonal/shared/Snowfall.tsx`
- `src/themes/seasonal/shared/effects.css`
- `src/themes/seasonal/shared/random.ts`
- `src/themes/seasonal/thanksgiving/ThanksgivingEffects.tsx`
- `src/themes/seasonal/thanksgiving/config.ts`
- `src/themes/seasonal/thanksgiving/theme.css`
- `src/themes/seasonal/types.ts`
- `src/tokenUsage.ts`
- `src/types.ts`
- `src/uiSettings.ts`
- `src/utils.ts`
- `src/utils/QNA.preview.tsx`
- `src/utils/QNA.tsx`
- `src/utils/cx.ts`
- `supabase/functions/api-keys/index.ts`
- `supabase/migrations/0001_init.sql`
- `supabase/migrations/0002_harden_profiles.sql`
- `supabase/migrations/0003_restore_table_grants.sql`
- `supabase/migrations/0004_payments.sql`
- `supabase/migrations/0005_byok_paywall.sql`
- `supabase/migrations/0006_remove_paywalls.sql`
- `supabase/migrations/0008_teams.sql`
- `supabase/migrations/0009_public_chat_activity.sql`
- `supabase/migrations/0011_thread_reply_kinds.sql`
- `supabase/queries/retention.sql`
- `test/Markdown.test.tsx`
- `test/UpdateNotification.test.tsx`
- `test/agentic.test.ts`
- `test/benchmarkEngine.test.ts`
- `test/contextLimits.test.ts`
- `test/diff.test.ts`
- `test/historyCompaction.test.ts`
- `test/permissions.test.ts`
- `test/providerContracts.test.ts`
- `test/setup.ts`
- `test/staticChecks.test.ts`
- `test/store.test.ts`
- `test/toolContracts.test.ts`
- `test/updateCheck.test.ts`
- `test/utils.test.ts`
- `vite.benchmark.config.ts`
- `vitest.config.ts`

## Diff summary

```text
.github/workflows/platform-builds.yml              |   20 +-
 .github/workflows/repository-audit.yml             |  114 +
 .github/workflows/verify.yml                       |   77 +
 .gitignore                                         |    6 +
 ASSET_PROVENANCE.md                                |   36 +
 EULA.md                                            |  159 +-
 LICENSE                                            |  190 +-
 PRIVACYPOLICY.MD                                   |  127 +-
 README.md                                          |   40 +-
 RELEASE_NOTES_v1.17.0.md                           |  199 ++
 RELEASE_NOTES_v1.18.0.md                           |  189 ++
 RELEASE_NOTES_v1.19.0.md                           |  389 +++
 RELEASE_NOTES_v1.20.0.md                           |  508 ++++
 RELEASE_NOTES_v1.21.0.md                           |  575 ++++
 SECURITY.md                                        |    4 +-
 TERMSOFUSE.md                                      |   55 +
 TestProduct.FCStd                                  |  Bin 0 -> 4337 bytes
 TestProduct1.FCStd                                 |  Bin 0 -> 8505 bytes
 audit-all.cjs                                      |    4 +-
 audit-detail.cjs                                   |    4 +-
 benchmark.html                                     |   12 +
 check_auth.ps1                                     |    4 +-
 check_settings.bat                                 |    4 +-
 compiler-audit.cjs                                 |    4 +-
 compiler-summary.cjs                               |    4 +-
 components/BlurText.preview.tsx                    |   11 +
 components/BlurText.tsx                            |    7 +-
 components/BrandMark.preview.tsx                   |   17 +
 components/BrandMark.tsx                           |   77 +
 components/CallChip.preview.tsx                    |   21 +
 components/CallChip.tsx                            |   11 +-
 components/ChatHistorySidebar.tsx                  |  141 +-
 components/ErrorTab.preview.tsx                    |   22 +
 components/ErrorTab.tsx                            |    4 +-
 components/InfoPanel.tsx                           |    6 +-
 components/LocalModels.tsx                         | 1529 +++++-----
 components/PrivacyPolicy.tsx                       |   38 +-
 components/PromptBar.tsx                           |   11 +-
 components/RateNotification.tsx                    |   78 +
 components/StarBorder.preview.tsx                  |   21 +
 components/Tab2.tsx                                |   19 +-
 components/TextType.preview.tsx                    |   15 +
 components/ThinkingIndicator.preview.tsx           |   71 +
 components/ThinkingIndicator.tsx                   |  283 +-
 components/UpdateNotification.preview.tsx          |   29 +
 components/UpdateNotification.tsx                  |   18 +-
 components/plugins.tsx                             |  755 ++++-
 csrun.cjs                                          |    4 +-
 discord_screenshot.png                             |  Bin 0 -> 24718 bytes
 electron/computerUse.cjs                           | 1615 ++++++++++
 electron/computerUseAtspi.py                       |  290 ++
 electron/computerUseInput.py                       |  307 ++
 electron/freecad-mcp.cjs                           |  586 ++++
 electron/freecad.cjs                               |  347 +++
 electron/llamacpp.cjs                              |  702 ++++-
 electron/main.cjs                                  |  401 ++-
 electron/mcpScan.cjs                               |  308 ++
 electron/vnc.cjs                                   |  190 ++
 electron/x11Input.py                               |  682 +++++
 eslint.config.js                                   |   15 +-
 fix-app.ps1                                        |    4 +-
 gitdiff.cjs                                        |    4 +-
 licenses/freecad-mcp-MIT.txt                       |   21 +
 list-problems.cjs                                  |    4 +-
 package-lock.json                                  | 1342 ++++++++-
 package.json                                       |   77 +-
 preview.html                                       |   12 +
 report-problems.cjs                                |    4 +-
 scripts/build-freecad.mjs                          |   96 +
 scripts/desktop-build.mjs                          |   13 +-
 scripts/electron-dev.mjs                           |    2 +-
 scripts/full-repo-validation.mjs                   |   19 +
 scripts/generate-icons.mjs                         |    2 +-
 scripts/generate-release-notes.mjs                 |    4 +-
 scripts/notify/.env.example                        |   12 +
 scripts/notify/.gitignore                          |    5 +
 scripts/notify/README.md                           |   69 +
 scripts/notify/emails/README.md                    |   75 +
 scripts/notify/emails/org-rename.html              |   48 +
 scripts/notify/emails/org-rename.txt               |   12 +
 scripts/notify/emails/windows-bug-alert.html       |   80 +
 scripts/notify/emails/windows-bug-alert.txt        |   23 +
 scripts/notify/recipients.example.csv              |    3 +
 scripts/notify/send-email.mjs                      |  206 ++
 scripts/notify/windows-bug-alert.md                |   32 +
 scripts/preview-component.mjs                      |   63 +
 scripts/repo-audit-100.mjs                         |  167 ++
 scripts/smoke-launch.mjs                           |   75 +
 src/3rdptycomponent/FaultyTerminal.tsx             |  943 ++++++
 src/App.tsx                                        | 2248 ++++++++++++--
 src/DesktopWindow.tsx                              |   16 +
 src/agentBrand.ts                                  |   62 +
 src/agentic.ts                                     | 2051 ++++++++++++-
 src/aiMedia.ts                                     |  396 +++
 src/assets/images/fd.webp                          |  Bin 0 -> 8358 bytes
 src/assets/images/freecadbanner.png                |  Bin 0 -> 45860 bytes
 src/assets/images/gitbanner.png                    |  Bin 0 -> 95618 bytes
 src/assets/images/gmailbanner.png                  |  Bin 0 -> 12738 bytes
 src/assets/images/higgs.svg                        |   11 +
 src/assets/images/higgs.webp                       |  Bin 0 -> 7028 bytes
 src/assets/images/higgsbanner.webp                 |  Bin 0 -> 59926 bytes
 src/assets/images/spotbanner.jpg                   |  Bin 0 -> 528702 bytes
 src/benchmark/BenchmarkApp.tsx                     |  802 +++++
 src/benchmark/benchmarkEngine.ts                   |  436 +++
 src/benchmark/main.tsx                             |   12 +
 src/brandIcons.ts                                  |   91 +
 src/canvasjs-react-charts.d.ts                     |   21 +
 src/components/AccountActivityGraph.tsx            |  183 ++
 src/components/AccountSection.tsx                  |  650 ++--
 src/components/AgentGate.preview.tsx               |  103 +
 src/components/AgentGate.tsx                       |  266 ++
 src/components/AgentRelay.preview.tsx              |   17 +
 src/components/AgentRelay.tsx                      |  258 ++
 src/components/AgenticActivity.preview.tsx         |   96 +
 src/components/AgenticActivity.tsx                 |  594 +++-
 src/components/BrowserPreview.tsx                  |   36 +-
 src/components/LoginModal.tsx                      |   18 +-
 src/components/Markdown.preview.tsx                |   40 +
 src/components/Markdown.tsx                        |   29 +-
 src/components/MediaEditor.tsx                     | 3158 ++++++++++++++++++++
 src/components/PermissionMenu.tsx                  |  145 +
 src/components/ReasoningPanel.tsx                  |  106 +
 src/components/SettingsPanel.tsx                   | 2421 +++++++++------
 src/components/TrimRange.tsx                       |  521 ++++
 src/components/VirtualDesktopViewer.tsx            |  460 +++
 src/components/VncView.tsx                         |  180 ++
 src/components/promot.preview.tsx                  |   15 +
 src/components/promot.tsx                          |  127 +
 src/components/seasonal/SeasonalEffects.tsx        |   24 -
 src/components/ui/ai-prompt-composer.preview.tsx   |   28 +
 src/components/ui/ai-prompt-composer.tsx           | 2417 +++++++++++++++
 src/components/ui/c-message-3-utils/bubble.tsx     |   44 +
 src/components/ui/c-message-3-utils/message.tsx    |  104 +
 ...ractive-llm-token-context-window-visualizer.tsx |  404 +++
 src/components/ui/matte-scrub-slider.tsx           |   68 +
 src/components/ui/slider-number-flow.tsx           |   65 +
 src/contextLimits.ts                               |  226 ++
 src/diff.ts                                        |    2 +-
 src/editor.css                                     |   25 +-
 src/errorContext.tsx                               |    2 +-
 src/freecad.ts                                     |  117 +
 src/gmail.ts                                       |    2 +-
 src/higgsfield.ts                                  |  338 +++
 src/historyCompaction.ts                           |  262 ++
 src/index.css                                      |  194 +-
 src/lib/attachments.ts                             |    5 +
 src/lib/auth.ts                                    |    6 +-
 src/lib/byok.ts                                    |    4 +-
 src/lib/chatActivity.ts                            |   97 +
 src/lib/cloudSync.ts                               |    7 +-
 src/lib/deepLink.ts                                |    2 +-
 src/lib/pluginBootstrap.ts                         |    5 +-
 src/lib/pluginCloud.ts                             |    2 +-
 src/lib/ratePrompt.ts                              |  105 +
 src/lib/supabase.ts                                |    2 +-
 src/lib/updateCheck.ts                             |  105 +-
 src/llamacpp.ts                                    |   29 +
 src/localModels.ts                                 |   61 +-
 src/locales/de.json                                |    7 +-
 src/locales/en.json                                |  291 +-
 src/locales/es.json                                |    7 +-
 src/locales/fr.json                                |    7 +-
 src/locales/hi.json                                |    7 +-
 src/locales/ja.json                                |    7 +-
 src/locales/ko.json                                |    7 +-
 src/locales/pt.json                                |    7 +-
 src/locales/ru.json                                |    7 +-
 src/locales/zh.json                                |    7 +-
 src/main.tsx                                       |   11 +-
 src/mcp.ts                                         |   54 +-
 src/mediaEditorState.ts                            |  299 ++
 src/modelCatalog.ts                                |  395 +++
 src/novnc.d.ts                                     |   37 +
 src/permissions.ts                                 |   82 +
 src/preview/PreviewShell.tsx                       |   94 +
 src/preview/README.md                              |   52 +
 src/preview/main.tsx                               |   26 +
 src/projectIndex.ts                                |    2 +-
 src/providerConnection.ts                          |   49 +-
 src/providers.ts                                   |  416 ++-
 src/serverManager.ts                               |    2 +-
 src/speech.ts                                      |   75 +
 src/store.ts                                       |   68 +-
 src/swarm.ts                                       |  747 +++++
 src/teamTabs/agentinteg.tsx                        |  257 ++
 src/teamTabs/assis.ts                              |  639 ++++
 src/teamTabs/chatthread.tsx                        |  837 ++++++
 src/teamTabs/collaborativetab.tsx                  |  906 ++++++
 src/teamTabs/userprofile.tsx                       |  582 ++++
 src/themes/registry.ts                             |   58 -
 src/themes/seasonal/README.md                      |   48 -
 src/themes/seasonal/christmas/config.ts            |   10 -
 src/themes/seasonal/christmas/theme.css            |  193 --
 src/themes/seasonal/fall/FallEffects.tsx           |   15 -
 src/themes/seasonal/fall/config.ts                 |   10 -
 src/themes/seasonal/fall/theme.css                 |  113 -
 src/themes/seasonal/halloween/HalloweenEffects.tsx |   76 -
 src/themes/seasonal/halloween/config.ts            |   10 -
 src/themes/seasonal/halloween/theme.css            |  116 -
 src/themes/seasonal/shared/FallingLeaves.tsx       |   98 -
 src/themes/seasonal/shared/RisingMotes.tsx         |   48 -
 src/themes/seasonal/shared/Snowfall.tsx            |   45 -
 src/themes/seasonal/shared/effects.css             |  529 ----
 src/themes/seasonal/shared/random.ts               |    9 -
 .../seasonal/thanksgiving/ThanksgivingEffects.tsx  |   38 -
 src/themes/seasonal/thanksgiving/config.ts         |   10 -
 src/themes/seasonal/thanksgiving/theme.css         |  118 -
 src/themes/seasonal/types.ts                       |   42 -
 src/tokenUsage.ts                                  |    2 +-
 src/types.ts                                       |   88 +-
 src/uiSettings.ts                                  |  232 +-
 src/utils.ts                                       |    2 +-
 src/utils/QNA.preview.tsx                          |   92 +
 src/utils/QNA.tsx                                  |  235 ++
 src/utils/cx.ts                                    |    2 +-
 supabase/functions/api-keys/index.ts               |    6 +-
 supabase/migrations/0001_init.sql                  |    4 +-
 supabase/migrations/0002_harden_profiles.sql       |    4 +-
 supabase/migrations/0003_restore_table_grants.sql  |    4 +-
 supabase/migrations/0004_payments.sql              |    4 +-
 supabase/migrations/0005_byok_paywall.sql          |    4 +-
 supabase/migrations/0006_remove_paywalls.sql       |    4 +-
 supabase/migrations/0008_teams.sql                 |  288 ++
 supabase/migrations/0009_public_chat_activity.sql  |   30 +
 supabase/migrations/0011_thread_reply_kinds.sql    |   13 +
 supabase/queries/retention.sql                     |   88 +
 test/Markdown.test.tsx                             |   22 +
 test/UpdateNotification.test.tsx                   |   43 +
 test/agentic.test.ts                               |   15 +
 test/benchmarkEngine.test.ts                       |   95 +
 test/contextLimits.test.ts                         |   50 +
 test/diff.test.ts                                  |   15 +
 test/historyCompaction.test.ts                     |  170 ++
 test/permissions.test.ts                           |   21 +
 test/providerContracts.test.ts                     |   52 +
 test/setup.ts                                      |    7 +
 test/staticChecks.test.ts                          |   45 +
 test/store.test.ts                                 |   31 +
 test/toolContracts.test.ts                         |   53 +
 test/updateCheck.test.ts                           |   71 +
 test/utils.test.ts                                 |   18 +
 vite.benchmark.config.ts                           |   38 +
 vitest.config.ts                                   |   12 +
 243 files changed, 39852 insertions(+), 4671 deletions(-)
 create mode 100644 .github/workflows/repository-audit.yml
 create mode 100644 .github/workflows/verify.yml
 create mode 100644 ASSET_PROVENANCE.md
 create mode 100644 RELEASE_NOTES_v1.17.0.md
 create mode 100644 RELEASE_NOTES_v1.18.0.md
 create mode 100644 RELEASE_NOTES_v1.19.0.md
 create mode 100644 RELEASE_NOTES_v1.20.0.md
 create mode 100644 RELEASE_NOTES_v1.21.0.md
 create mode 100644 TERMSOFUSE.md
 create mode 100644 TestProduct.FCStd
 create mode 100644 TestProduct1.FCStd
 create mode 100644 benchmark.html
 create mode 100644 components/BlurText.preview.tsx
 create mode 100644 components/BrandMark.preview.tsx
 create mode 100644 components/BrandMark.tsx
 create mode 100644 components/CallChip.preview.tsx
 create mode 100644 components/ErrorTab.preview.tsx
 create mode 100644 components/RateNotification.tsx
 create mode 100644 components/StarBorder.preview.tsx
 create mode 100644 components/TextType.preview.tsx
 create mode 100644 components/ThinkingIndicator.preview.tsx
 create mode 100644 components/UpdateNotification.preview.tsx
 create mode 100644 discord_screenshot.png
 create mode 100644 electron/computerUse.cjs
 create mode 100644 electron/computerUseAtspi.py
 create mode 100644 electron/computerUseInput.py
 create mode 100644 electron/freecad-mcp.cjs
 create mode 100644 electron/freecad.cjs
 create mode 100644 electron/mcpScan.cjs
 create mode 100644 electron/vnc.cjs
 create mode 100644 electron/x11Input.py
 create mode 100644 licenses/freecad-mcp-MIT.txt
 create mode 100644 preview.html
 create mode 100644 scripts/build-freecad.mjs
 create mode 100644 scripts/full-repo-validation.mjs
 create mode 100644 scripts/notify/.env.example
 create mode 100644 scripts/notify/.gitignore
 create mode 100644 scripts/notify/README.md
 create mode 100644 scripts/notify/emails/README.md
 create mode 100644 scripts/notify/emails/org-rename.html
 create mode 100644 scripts/notify/emails/org-rename.txt
 create mode 100644 scripts/notify/emails/windows-bug-alert.html
 create mode 100644 scripts/notify/emails/windows-bug-alert.txt
 create mode 100644 scripts/notify/recipients.example.csv
 create mode 100644 scripts/notify/send-email.mjs
 create mode 100644 scripts/notify/windows-bug-alert.md
 create mode 100644 scripts/preview-component.mjs
 create mode 100644 scripts/repo-audit-100.mjs
 create mode 100644 scripts/smoke-launch.mjs
 create mode 100644 src/3rdptycomponent/FaultyTerminal.tsx
 create mode 100644 src/DesktopWindow.tsx
 create mode 100644 src/agentBrand.ts
 create mode 100644 src/aiMedia.ts
 create mode 100644 src/assets/images/fd.webp
 create mode 100644 src/assets/images/freecadbanner.png
 create mode 100644 src/assets/images/gitbanner.png
 create mode 100644 src/assets/images/gmailbanner.png
 create mode 100644 src/assets/images/higgs.svg
 create mode 100644 src/assets/images/higgs.webp
 create mode 100644 src/assets/images/higgsbanner.webp
 create mode 100644 src/assets/images/spotbanner.jpg
 create mode 100644 src/benchmark/BenchmarkApp.tsx
 create mode 100644 src/benchmark/benchmarkEngine.ts
 create mode 100644 src/benchmark/main.tsx
 create mode 100644 src/brandIcons.ts
 create mode 100644 src/canvasjs-react-charts.d.ts
 create mode 100644 src/components/AccountActivityGraph.tsx
 create mode 100644 src/components/AgentGate.preview.tsx
 create mode 100644 src/components/AgentGate.tsx
 create mode 100644 src/components/AgentRelay.preview.tsx
 create mode 100644 src/components/AgentRelay.tsx
 create mode 100644 src/components/AgenticActivity.preview.tsx
 create mode 100644 src/components/Markdown.preview.tsx
 create mode 100644 src/components/MediaEditor.tsx
 create mode 100644 src/components/PermissionMenu.tsx
 create mode 100644 src/components/ReasoningPanel.tsx
 create mode 100644 src/components/TrimRange.tsx
 create mode 100644 src/components/VirtualDesktopViewer.tsx
 create mode 100644 src/components/VncView.tsx
 create mode 100644 src/components/promot.preview.tsx
 create mode 100644 src/components/promot.tsx
 delete mode 100644 src/components/seasonal/SeasonalEffects.tsx
 create mode 100644 src/components/ui/ai-prompt-composer.preview.tsx
 create mode 100644 src/components/ui/ai-prompt-composer.tsx
 create mode 100644 src/components/ui/c-message-3-utils/bubble.tsx
 create mode 100644 src/components/ui/c-message-3-utils/message.tsx
 create mode 100644 src/components/ui/interactive-llm-token-context-window-visualizer.tsx
 create mode 100644 src/components/ui/matte-scrub-slider.tsx
 create mode 100644 src/components/ui/slider-number-flow.tsx
 create mode 100644 src/contextLimits.ts
 create mode 100644 src/freecad.ts
 create mode 100644 src/higgsfield.ts
 create mode 100644 src/historyCompaction.ts
 create mode 100644 src/lib/chatActivity.ts
 create mode 100644 src/lib/ratePrompt.ts
 create mode 100644 src/mediaEditorState.ts
 create mode 100644 src/modelCatalog.ts
 create mode 100644 src/novnc.d.ts
 create mode 100644 src/permissions.ts
 create mode 100644 src/preview/PreviewShell.tsx
 create mode 100644 src/preview/README.md
 create mode 100644 src/preview/main.tsx
 create mode 100644 src/speech.ts
 create mode 100644 src/swarm.ts
 create mode 100644 src/teamTabs/agentinteg.tsx
 create mode 100644 src/teamTabs/assis.ts
 create mode 100644 src/teamTabs/chatthread.tsx
 create mode 100644 src/teamTabs/collaborativetab.tsx
 create mode 100644 src/teamTabs/userprofile.tsx
 delete mode 100644 src/themes/registry.ts
 delete mode 100644 src/themes/seasonal/README.md
 delete mode 100644 src/themes/seasonal/christmas/config.ts
 delete mode 100644 src/themes/seasonal/christmas/theme.css
 delete mode 100644 src/themes/seasonal/fall/FallEffects.tsx
 delete mode 100644 src/themes/seasonal/fall/config.ts
 delete mode 100644 src/themes/seasonal/fall/theme.css
 delete mode 100644 src/themes/seasonal/halloween/HalloweenEffects.tsx
 delete mode 100644 src/themes/seasonal/halloween/config.ts
 delete mode 100644 src/themes/seasonal/halloween/theme.css
 delete mode 100644 src/themes/seasonal/shared/FallingLeaves.tsx
 delete mode 100644 src/themes/seasonal/shared/RisingMotes.tsx
 delete mode 100644 src/themes/seasonal/shared/Snowfall.tsx
 delete mode 100644 src/themes/seasonal/shared/effects.css
 delete mode 100644 src/themes/seasonal/shared/random.ts
 delete mode 100644 src/themes/seasonal/thanksgiving/ThanksgivingEffects.tsx
 delete mode 100644 src/themes/seasonal/thanksgiving/config.ts
 delete mode 100644 src/themes/seasonal/thanksgiving/theme.css
 delete mode 100644 src/themes/seasonal/types.ts
 create mode 100644 src/utils/QNA.preview.tsx
 create mode 100644 src/utils/QNA.tsx
 create mode 100644 supabase/migrations/0008_teams.sql
 create mode 100644 supabase/migrations/0009_public_chat_activity.sql
 create mode 100644 supabase/migrations/0011_thread_reply_kinds.sql
 create mode 100644 supabase/queries/retention.sql
 create mode 100644 test/Markdown.test.tsx
 create mode 100644 test/UpdateNotification.test.tsx
 create mode 100644 test/agentic.test.ts
 create mode 100644 test/benchmarkEngine.test.ts
 create mode 100644 test/contextLimits.test.ts
 create mode 100644 test/diff.test.ts
 create mode 100644 test/historyCompaction.test.ts
 create mode 100644 test/permissions.test.ts
 create mode 100644 test/providerContracts.test.ts
 create mode 100644 test/setup.ts
 create mode 100644 test/staticChecks.test.ts
 create mode 100644 test/store.test.ts
 create mode 100644 test/toolContracts.test.ts
 create mode 100644 test/updateCheck.test.ts
 create mode 100644 test/utils.test.ts
 create mode 100644 vite.benchmark.config.ts
 create mode 100644 vitest.config.ts
```

## Uncommitted changes in this build

These files are edited in the working tree, so they are part of the bundled
binaries even though they are outside the commit range above. Commit them
before tagging the release so the tag matches the shipped build:

- `M` `package-lock.json`
- `M` `package.json`

Tracked working-tree diff:

```text
package-lock.json | 4 ++--
 package.json      | 2 +-
 2 files changed, 3 insertions(+), 3 deletions(-)
```

