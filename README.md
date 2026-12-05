# dsh-provider-toggle

**English** · [简体中文](README.zh.md)

Adds a green/red enable switch to **every provider row** on the DSH
**Settings → Models** page, and hides disabled providers from the model
picker so the list stays short and quick to scan.

- **已显示** — the provider behaves exactly as before.
- **已隐藏** — its whole group disappears from the model picker.
  The model the current session is *already using* is never hidden, so
  switching away is always possible.

![The Models settings page with an inline switch on every provider row: DeepSeek 账号 and WorkBuddy on, OpenCode Zen off and dimmed, and the model picker on the right missing the hidden provider's group](assets/screenshot-models.png)

Left: **Settings → Models**, one switch per provider row. Right: the model
picker after OpenCode Zen was switched off — its whole group is gone.

Each provider row carries one inline switch, pinned immediately to the
left of that row's 编辑 / 删除 buttons, so the toggle sits where the row's
own controls already are. Green means the provider is shown in the model
picker, grey means it is hidden; a hidden provider's card name also dims
to 55%, so it is readable at a glance without opening the picker.

Every row gets one, including the signed-in account row (DeepSeek 账号):
the settings card is rendered from the provider directory rather than the
model catalog, so hiding its group never removes the card that carries
the switch.

Labels are fixed to Chinese (模型选择器 / 已显示 / 已隐藏). The shell ships
several UI languages, and a `navigator.language` probe reports the shell
locale instead of the reader's preference, so the copy does not follow it.

The choice is per machine, stored in the renderer's `localStorage` under
`dsh-provider-toggle:disabled-providers`, so it survives restarts and
needs no host-side endpoint. Nothing about the provider's credentials or
configuration is touched — disabling is purely a view filter, and flipping
the switch back restores the provider immediately.

## Visual design

Everything is drawn with the page's own theme variables, so light and dark
mode follow the shell instead of hard-coding colours:

| Part | Class | Notes |
| --- | --- | --- |
| Anchor | .dpt-anchor | Absolutely positioned button, 4px padding, theme hover ring. |
| Track | .dpt-track | 34x20 pill; grey when hidden, green with a soft halo when shown. |
| Knob | .dpt-knob | 16px white thumb, spring easing `cubic-bezier(.34,1.3,.64,1)`. |

Two accents are read from custom properties, so a theme can override them
without touching the plugin: --dpt-on (default #30a46c, shown) and
--dpt-off (default #8b8d98, hidden). The off state is deliberately neutral
grey rather than red: hiding a provider is a view preference, not an
error.

## Placement

The switch is registered on the `settings.models.provider-card` slot, and
that slot renders *below* the card's row head — the line that holds the
provider name and the 编辑 / 删除 buttons. So the switch is positioned, not
laid out: `placeAnchor()` measures the card's `[class*="rowActions"]`
element and writes `top` / `right` on the anchor, putting it in the same
vertical band as those buttons with an 8px gap.

The card itself is resolved by walking up from the anchor to the nearest
ancestor that contains a row name, and `position: relative` is applied to
it at runtime when the shell renders it as a static element. Both steps
matter for the signed-in account row: that row uses a different container
element type, and it has no 编辑 / 删除 cluster at all — the 已登录 tag sits
where the buttons would be. Without a fallback the absolutely positioned
island stays wherever the slot rendered it, which overlaps the provider
name.

So placement has two branches: with an action cluster, the anchor sits 8px
to the left of it; without one, the anchor is pinned `ANCHOR_INSET` (14px)
from the card's right edge and vertically centred in the card.

Re-measurement is driven by a `ResizeObserver` on the card plus a window
`resize` listener, both attached in a `useLayoutEffect` and torn down on
unmount. If the card cannot be measured (width 0 — hidden tab, collapsed
panel), placement bails out and leaves the anchor unpositioned rather than
writing a bogus offset.

The card-name dim uses a :has() rule scoped to the rowName CSS-module
class, matched by substring rather than full name, so a DSH release that
re-hashes the module still matches.

## Install

From GitHub, into the `desktop` profile:

```powershell
dsh plugin --profile desktop add github:ILIKESEEMOON/dsh-provider-toggle
```

then restart DSH. Adding the dependency alone is not enough — the profile has
to list the bundle as well:

```jsonc
// profiles/desktop/package.json
"dependencies": {
  "dsh-provider-toggle": "github:ILIKESEEMOON/dsh-provider-toggle"
},
"dsh": { "profile": { "bundles": [
  // ...
  "dsh-provider-toggle"
] } }
```

Working on the plugin locally? Point the dependency at your checkout instead
(`"dsh-provider-toggle": "link:C:/path/to/dsh-provider-toggle"`), run
`dsh plugin --profile desktop install`, and restart.

No `peerDependencies` are declared, so the boot compatibility gate
(`@deepseek-ai/dsh-app-boot`) never skips it.

## Uninstall

Run `dsh plugin --profile desktop remove dsh-provider-toggle`, drop the bundle
line from the profile, and restart. Also clear the stored state if you want a
clean slate:

```js
localStorage.removeItem("dsh-provider-toggle:disabled-providers");
```

## How it works

**The switch.** The Models page renders one card per provider row through
the `settings.models.provider-card` keyed slot, dispatching it with
`entryKey = settingsNs`. A keyed slot resolves an entry by exact key, so
the plugin registers one entry per settings namespace: `llm-pi-ai` (which
covers every custom provider), `llm-deepseek-account`,
`llm-deepseek-api-key`, plus an empty-string fallback for a row joined
from a registered route with no namespace. The namespaces are also
discovered at runtime from `remote.llm.listConfigurableProviders()` so a
renamed entry id cannot silently stop the switch from rendering.

**The filter.** `ctx.modelDirectories` exposes a shared
`ModelCatalogDirectory` plus one `ModelDirectory` per session. The
per-session `ModelDirectory.syncInputs()` is the single funnel every state
change passes through (selection, `load`, catalog subscription,
reconnect), and it is the only place that knows the session's `current`
model. The plugin wraps `syncInputs` and filters the resulting store
there.

It deliberately does **not** filter the shared catalog: a catalog
snapshot carries no session context, so filtering it can only guess a
`current` from the app default — which would drop the model a session is
actively using. The catalog is left untouched, which is also why
re-enabling a provider restores its group immediately: re-running
`syncInputs` reads the still-unfiltered catalog.

Filtering is also applied to the value `directory.load()` returns, so a
consumer reading the return value directly stays covered even if the
funnel is renamed in a future release.

Every installed patch delegates to the original implementation and
tolerates an unexpected shape; a wrapper that cannot recognize the object
it is given does nothing rather than throwing. `apply()` is idempotent
(marked with a `Symbol.for(...)` key) and its `ctx.effect` cleanup
restores the original methods.

## Files

| File | Purpose |
| --- | --- |
| `lib/index.js` | Host half — an empty `apply()`, required by the loader. |
| `lib/client.js` | Browser half — the switch and the model-picker filter. |
| `cordis.patch.yml` | `- insert:` → `id: provider-toggle`. |

## Notes

- Only the models *picker* is filtered. Settings → Models keeps showing
  every row (that is where the switch lives), and the list is widened
  again the moment a provider is re-enabled.
- Hiding is a client-side view concern, so a provider disabled here is
  still reachable by an explicit API call.
- The switch uses plugin-owned `dpt-` classes and a
  `data-dsh-provider-toggle` attribute. It never selects on the host's
  CSS-module hashes, which change between DSH releases.
