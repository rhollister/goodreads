# Available Reads — Audible Edition

A browser extension (Chrome / Edge / Firefox) that shows **library availability on Audible pages** — see whether your libraries (and hoopla libraries) have the audiobook **before you spend a credit**. Everything the original Available Reads does on Goodreads still works, untouched.

## Features

- **Audible.com product pages**: an availability banner with per-library rows — 🎧 available-now counts, wait estimates, holds ratios — across **every library you add, with no cap**
- **hoopla, multi-account**: add each hoopla login you hold (email + password); every account is logged in, identified, and searched — rows labeled **"at hoopla (LibraryName)"**, since hoopla collections differ per library
- **Goodreads pages**: upstream behavior, untouched
- **Self-healing on Audible**: Audible re-renders its pages constantly; the banner re-hangs itself if wiped and relocates if its anchor is hidden
- **Tidy results**: top hits shown, "show N more" for the rest

## Install (Chrome — load unpacked)

1. Keep the `dist/` folder somewhere permanent
2. `chrome://extensions` → enable **Developer mode**
3. **Load unpacked** → select the `dist/` folder
4. Open any Audible book page (`audible.com/pd/...`) and look for the banner

## Set up your libraries

1. Extension options → add your OverDrive/Libby libraries (search by name, add as many as you like)
2. Choose formats (audiobooks/ebooks) and display preferences
3. Optional: paste a `hooplaAccounts.json` or add hoopla logins one at a time in the **Hoopla accounts** section

## Privacy

- Hoopla credentials are stored **only** in your browser's local extension storage on your own computer — never synced, never uploaded, never included in this repository
- Credentials are sent **only** to hoopla's own login API when logging in or searching
- OverDrive searches go directly from your browser to OverDrive's public API

## Credits & provenance

- Audible support, hoopla multi-account search, and the self-healing banner were contributed by **sage — a friend of the author**.

- Upstream: [rhollister/goodreads](https://github.com/rhollister/goodreads) ("Available Reads") — the OverDrive engine, Goodreads integration, and options framework
- The hoopla login/search API flow and the JSON-LD page-extraction strategy were learned from studying the shipped code of the (closed-source) Library Extension
- Audible support, hoopla multi-account search, and self-healing banner added in this fork

## License

Same license as upstream (see LICENSE).
