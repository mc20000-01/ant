# Extensions in depth

Each extension is a standard Scratch/MistWarp extension: a class with
`getInfo()` and methods. `use "name" from "https://sandisk.rotur.page/extensions/file.js"`
registers it. The full block surface is below.

## `keylog.js` (`keylog`)

Keyboard capture + browser info.

- `dump`, `clear`, `record`, `log`, `copy`, `copyAnsi`, `autocopy`, `getText`
- `save`, `saveText`, `saveStore`, `loadStore`
- `putText` — inject text
- `frame`, `frameOff` — draw a frame counter
- `lastKey`, `lastKeyCode`, `keyCount`
- `glyphIndex` — index of a glyph in the font (used by text case)
- `consoleLog`
- `clockText`, `batteryText`, `screenSize` — status reporters

## `net.js` (`net`)

Fetch/proxy/bridge.

- `pageText URL` — readable text
- `title URL`
- `fetchText URL` — raw text
- `imageCells URL COLS ROWS CELLW CELLH CAP` — raster to pen cells
- `imageSize URL`
- `page URL` — full page payload (`title [[ANTKNL]] body`)
- `pageLinks URL`
- `status`
- `bridgeHealth` — terminal bridge `/health`
- `bridgeRun CMD` — run a host command via the bridge
- `configure PROXY BRIDGE` — set proxy/bridge URLs at runtime (called by `cfg`)

`get()` tries direct fetch, then falls back through `PROXY+target`.

## `rotur.js` (`antrotur`)

Docs/Sable/notebook/reminders/token auth.

- `feed N`, `post TEXT`
- `create`, `apps`
- `user NAME`
- `docs QUERY`, `doc PATH`
- `sable`
- `workspace`
- `whoami`
- `forget`

Docs are read live from `REPO`/`DOCS_REV`, with `antdocs` (offline bundle) as
fallback.

## `rotur-docs.js` (`antdocs`)

Empty block surface; embeds the offline docs corpus (102 pages) as data so
`rotur docs` works with no network.

## `img2bmp.js` (`img2bmp`)

- `toBmp URL`
- `toBmpNatural URL`
- `toBmpStrip URL`

## `jsrun.js` (`jsrun`)

Page widgets (separate from the shell's `js` which uses EvalPlus).

- `run`, `evaluate`, `capture`
- `addScript`, `addScriptSrc`, `addStyle`, `addStyleSrc`, `removeTag`
- `addButton`, `addTextbox`, `alignWidgets`, `clearWidgets`
- `bindKey`, `unbindKey`

## `OriginChats.js` (`mistiumoriginchats`)

Full OriginChats client. Blocks include:
`connect`, `loginWithRotur`, `login`, `registerBot`, `setClient`,
`setServerPassword`, `setInviteCode`, `disconnect`, `isConnected`,
`isLoggedIn`, hats `whenLoggedIn`/`whenDisconnected`/`whenMessage`,
`setAutoReconnect`, `isReconnecting`, `myUsername`, `serverName`, `lastError`,
`message`, `mentionsMe`, `send`, `reply`, `react`, `sendTyping`,
`sentMessage`, `editSent`, `deleteSent`, `sendAndGetID`, `editMessage`,
`deleteMessage`, hats `whenEdited`/`whenDeleted`, `loadMessages`,
`loadedCount`, `loadedMessage`, `userCount`, `userAt`, `userInfo`, `isOnline`,
`hasRole`, and moderation/admin blocks.

## `roturVoice.js` (`roturCall`)

WebRTC voice/video calls.

- `extKeepAlive`
- `connect`, `disconnectPeer`, `hangup`
- `enableAudio`, `enableVideo`
- `callPeer`, `answerCall`
- `renderLocalVideo`, `renderRemoteVideo`
- `isConnected`, `onCall`, `isCallIncoming`
- `hasAudio`, `hasVideo`, `partnerHasVideo`
- `getStatus`, `getCallStatus`, `getName`, `getCallPartner`,
  `getIncomingCaller`

## Built-in Rotur extensions (MistWarp)

`rotur`, `roturEconomy`, `roturKeys`, `roturStatus`, `roturSocial`, `roturShop`,
`roturFiles`. They compile to blocks like `rotur_loggedIn`,
`roturStatus_statusOf`. `roturEconomy` only keeps `economyStats`/`mostGained`
(credits/transfers were removed upstream).

## Hosting note

Extensions are served from `https://sandisk.rotur.page/extensions/…`, which
must send CORS headers (GitHub Pages does). Rotur git raw does **not** send
`Access-Control-Allow-Origin`, so avoid pointing `use` at it.
