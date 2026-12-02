# Building and releasing the LKB Harmony template

This folder is the **shippable template**. It is not generated wholesale by the Angular
build — the build produces `../lkb-standalone/www/`, and a handful of files are copied out
of it by hand with two path fixes applied. Skipping those fixes silently breaks every
image in the template, so do not shortcut them.

Angular source lives in `../lkb-standalone/`.

---

## 1. Build

```bash
cd ../lkb-standalone
npm run build:prod
```

Output lands in `../lkb-standalone/www/` with hashed filenames, e.g.
`main.012a6579f43eeef1.js`.

## 2. Copy the JS and strip the hashes

Copy the four bundles into `js/`, dropping the hash from each name:

| From `www/` | To `js/` |
|---|---|
| `main.<hash>.js` | `main.js` |
| `polyfills.<hash>.js` | `polyfills.js` |
| `runtime.<hash>.js` | `runtime.js` |
| `scripts.<hash>.js` | `scripts.js` |

In practice **only `main.js` changes**. `polyfills`, `runtime` and `scripts` are usually
byte-identical between builds, so compare before recopying:

```bash
md5sum www/polyfills.*.js ../lkb-standalone-template/js/polyfills.js
```

Do **not** copy `js/es6-shim.min.js` or `js/template-loader.js` — those come from
`mtemplate-loader` and are not build output.

## 3. Fix the image paths in `main.js`  ← the step that breaks things when missed

The production build is made with `--base-href /VolvoLKB/ --deploy-url /VolvoLKB/`, so
asset URLs come out wrong for a Harmony template. Two replacements, both in `js/main.js`:

```bash
cd ../lkb-standalone-template

# 3a. assets/images -> images   (16 occurrences as of 1.7.0)
sed -i 's|assets/images|images|g' js/main.js

# 3b. the hashed, prefixed backspace.png -> images/keyboard/backspace.png
#     Note the /VolvoLKB/ prefix goes too, not just the hash.
sed -i 's|/VolvoLKB/backspace\.[a-z0-9]*\.png|images/keyboard/backspace.png|g' js/main.js
```

Up to 1.10.1 this step produced a bare `backspace.png`. Nothing serves that path (it is not
in the zip root), so the erase key on the insurance numpad showed as an empty box.

## 4. Copy `mframe.json` / `styles.css` only if they changed

- `mframe.json` — copy from `www/` whenever a template parameter was added or edited.
- `css/styles.css` — **do not blindly overwrite.** The template's copy is much larger than
  the build's and is not a straight copy. Only touch it for a deliberate reason.

## 5. Verify before compiling

The last shipped zip is the ground truth. Extract its `js/main.js` and match the profile:

```bash
# should print: 0, 0, and "images/keyboard/backspace.png"
# (zips up to 1.10.1 print a bare "backspace.png" here: the broken path 3b now fixes)
grep -o "assets/images" js/main.js | wc -l
grep -o "/VolvoLKB/"    js/main.js | wc -l
grep -o "[a-z/]*backspace[^\"')]*" js/main.js | sort -u

# syntax check
node --check js/main.js

# no dev-only file is about to be compiled
ls index.dev.html && echo "^ must NOT end up in the zip"
```

Then confirm every `images/...` path referenced in the bundle exists on disk.

## 6. Compile, bump, upload

`mtemplate compile`, the version bump in `package.json`, and the Harmony upload are
Taras's steps.

The zip root will contain exactly these four files:

```
index.html   mframe.json   mtemplate.json   package.json
```

plus `js/ css/ fonts/ images/` from the `mtemplate.json` mounts. That root list is a
hardcoded whitelist at the end of `compile.js`, so **`index.dev.html` can never end up in
the zip** — no need to check for it or move it out of the way before compiling.

---

## Testing the template locally

`index.dev.html` is a copy of `index.html` with a **fake Harmony player** in its `<head>`.
It lets you run the built template in a plain browser against a real Wayke inventory — no
player, no upload.

```bash
mtemplate watch          # live-server on this folder; opens index.html
```

Then change the address bar to **`/index.dev.html`**. No renaming needed — `mtemplate watch`
serves the whole folder, it just opens `index.html` because that is the directory index.
Live-reload keeps you on that path afterwards, so it is a one-time URL edit per session.

`mtemplate watch` takes no options (its `builder` is `undefined`), so there is no flag to
make it open the dev page directly.

It supplies test values for every `mframe.json` parameter: the Wayke API URL and token, 12
Bilbolaget dealer IDs, the dealership name filters, `InterestRate`, and `SessionIdleTimeout`.
One of those dealer IDs returns no vehicles and is marked `// no stock` in the file.
Bilbolaget's lender charges fees, so its cars show a different effective rate per car and per
slider position — useful for testing the finance box.

It also stubs `createAnalyticsEvent`, so the analytics stream prints to the browser console
with an `[analytics]` prefix.

Under `mtemplate watch` the real `js/template-loader.js` and `js/es6-shim.min.js` do resolve
— `mtemplate.json` mounts `/js` from `node_modules/mtemplate-loader/release/js` as well as
from `js/`. The fake player still wins, because `index.dev.html` installs `window.Loader`
before `template-loader.js` runs and that file only does
`window['Loader'] = window['Loader'] || new Loader()`.

(If you serve this folder with some other static server, those two files 404 — they live in
`node_modules`, not here. That is the server's missing mounts, not a fault in the template.)

To exercise the idle reset without waiting three minutes, temporarily lower
`SessionIdleTimeout` in this file — **and put it back to `180` afterwards.**

**Rules for this file:**

- It is **development only** and must never be compiled or uploaded. See step 6.
- Keep its parameter list in sync with `mframe.json`. When you add a template parameter,
  add it here too, or local testing silently falls back to a default.
- The old inline version of this player lived in `index.html` guarded by
  `if (!window.Player)`. It was moved out so the shipped `index.html` carries no test code
  at all.

For iterating on Angular code, prefer `ng serve` in `../lkb-standalone/` — that path uses
the dev defaults in `harmony-config.service.ts` instead of this file. `index.dev.html` is
specifically for verifying the **built** template.
