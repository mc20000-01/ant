# Extensions

## Embedded / self-hosted (loaded from GitHub raw URLs)
- `keylog` — keyboard debug + glyph index
- `net` — fetch/proxy/bridge
- `jsrun` — page widgets
- `img2bmp` — image rendering
- `antrotur` — docs/Sable/notebook/reminders/token auth
- `antdocs` — offline Rotur docs (102 pages)
- `mistiumoriginchats` — OriginChats client
- `roturCall` — Rotur Voice

## Built-in (MistWarp)
- `rotur`, `roturEconomy`, `roturKeys`, `roturStatus`, `roturSocial`, `roturShop`, `roturFiles`

## Third-party (URL-loaded)
- EvalPlus, runtimeoptions, terminal, drives, iframePlus, Python, GitHub, etc.

## Notes
- `roturGroups` is intentionally omitted (not available).
- Built-in native calls are guarded by `rotur.loggedIn()` to avoid login popups.
- Extensions load from `https://raw.githubusercontent.com/mc20000-01/ant/<commit>/extensions/...`
- Migration to `https://git.rotur.dev/SanDisk/ant` is in progress; raw base becomes `https://git.rotur.dev/SanDisk/ant/raw/branch/main/extensions/...`
