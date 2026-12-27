# Shelf

Search for audiobooks in the Spotify Web Player from Chrome. Each search starts fresh. No saving, tagging, or personal library is required.

## Install or update

1. Download the ZIP from GitHub **Code → Download ZIP** and unzip it.
2. In desktop Chrome, go to `chrome://extensions` and enable **Developer mode**.
3. Select **Load unpacked** and choose the directory containing `manifest.json`. If updating the same directory, replace its files and select **Reload** on the Shelf extension card. Allow access to `open.spotify.com` when prompted.
4. Sign in to the Spotify Web Player in the same Chrome profile. Click **Shelf** in the Extensions menu.

## Search

- **Author** searches Spotify audiobooks and matches the name against the author credit. Try a surname for authors with initials.
- **Genre** looks for a matching Spotify genre page with book links. When that fails, Shelf labels the fallback as a Spotify keyword search. Keyword results can be less precise.
- **Search** reads the visible tags on the result cards. An author search reuses an open matching Spotify audiobook search in this window or opens one temporary background tab. Genre searches can also load a collection. **Stop** cancels the search. **Load more results** scans for more cards in a temporary tab. Only clicking a title opens a book page.

To check the setup, search **Author** for **Gary L. Roberts**. If Spotify shows **∞ • Unlimited listening** on the card for [Doc Holliday: The Life and Legend](https://open.spotify.com/show/2nTUN0Y7jIoKF4kjixGO7f) in your account, that edition should appear. Shelf reads the label each time. The infinity icon alone does not qualify a book.

## Limits and privacy

Shelf looks for explicit English “Unlimited listening” labels on result cards. A price, a play button, “Included in Premium” or monthly hours cannot qualify a book by themselves. Unknown books stay hidden. If Spotify does not show the label on the web, Shelf can miss eligible books. Zero verified matches does not mean none are available.

Only results Spotify loads can be checked. If a label appears only on a book page, that book will be skipped. Access can depend on plan, country and edition. The extension uses the Spotify site permission and scripting to inspect rendered pages. It has no backend, never starts playback and does not store results. As with normal browsing, Spotify and your browser may retain search and page history.

## Development

No build step. Run `python tests/search.py` with Python Playwright and Chromium installed. The test uses mock Chrome APIs and offline page fixtures, including simulated access labels. It does not verify account-specific labels on Spotify.
