English | [简体中文](README.zh.md)

# 101Movies

Minimalist movie, TV, and anime site built with vanilla TypeScript and CSS. Zero UI frameworks.

![101Movies Preview](docs/preview.png)

## Player Features

<p>
  <img src="docs/ui-player-controls.svg" width="100%" alt="101Movies Player Controls" />
</p>

* **Seek Preview**: Hover or scrub the progress bar to preview frames on desktop
* **5.1 / 7.1 Surround**: Multichannel surround sound upmixing on desktop
* **AI Enhance**: Real time 2× upscaling, debanding, and auto HDR on desktop
* **Danmaku**

## Seasons, Sources & Sync

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/ui-episodes.svg" width="100%" alt="Multi Season Integration and Source Switching" />
      <p><strong>Multi Season &amp; Sources</strong></p>
      <ul>
        <li>Merges multi season shows into one page</li>
        <li>Next Episode, Auto Next, and resume</li>
        <li>Auto switches sources on failure, plus manual search</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <img src="docs/ui-sync.svg" width="100%" alt="No Account 4 Digit Device Sync" />
      <p><strong>Cross Device Sync (No Account)</strong></p>
      <ul>
        <li>Pair phone, PC, and TV with a 4 digit code</li>
        <li>Syncs watch history, progress, and saved list</li>
        <li>Merges lists automatically on first pair</li>
      </ul>
    </td>
  </tr>
</table>

## Watch Party

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/ui-watch-party-room.svg" width="100%" alt="Watch Party Room Popover and Bottom Bar Button" />
      <p><strong>Rooms &amp; Sync</strong></p>
      <ul>
        <li>Open from the button beside Trending on desktop</li>
        <li>Share a 6 digit code or invite link with friends</li>
        <li>Syncs play, pause, seek, and episode switches</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <img src="docs/ui-watch-party-player.svg" width="100%" alt="Watch Party Live Player Reactions" />
      <p><strong>Live Reactions &amp; Handoff</strong></p>
      <ul>
        <li>Send live reactions right from the player bar</li>
        <li>Auto host handoff if the host leaves</li>
        <li>No accounts or screen sharing needed</li>
      </ul>
    </td>
  </tr>
</table>

## Android TV App

<p>
  <img src="docs/ui-android-tv.png" width="100%" alt="101Movies Android TV App" />
</p>

* **Lightweight**: Tiny 34 KB app for Android TV, Google TV, and TV boxes
* **Remote Ready**: Full TV remote navigation
* **Auto Updated**: Web updates appear automatically
* **Download**: Grab [101movies-tv.apk](https://github.com/dexterchock/101movies/releases/latest/download/101movies-tv.apk) from [Releases](https://github.com/dexterchock/101movies/releases/latest) or build from [android-tv/](android-tv/)

## Highlights

* **Ad Filtering**: Automatically skips spliced video ads
* **Clean & Private**: No popups, no accounts, no tracking
* **Minimal UI**: TMDB trending, rankings, search, and EN / 简体中文 switcher
* **Every Screen**: Phones, tablets, desktops, Android TV ([APK](https://github.com/dexterchock/101movies/releases/latest)), and old Smart TVs

## Run locally

Requires Node.js 22+ and a free [TMDB API key](https://www.themoviedb.org/settings/api).

```bash
npm install
```

Add `.env`:

```env
TMDB_API_KEY=your_tmdb_api_key
VOD_SITES_JSON='[{"id":"example","name":"Server 1","api":"https://example.com/api.php/provide/vod","enabled":true,"tier":3}]'

# Optional
# VOD_PROXY_SECRET=your_random_secret
# DANMU_API_URL=https://your-danmu.example.com/token
```

```bash
npm run dev
```

## Disclaimer

This repository contains only the frontend UI, metadata helpers, and player utilities. It does not host or bundle any video files or third party streaming sources.

## Contact

For questions, feedback, or general inquiries, reach out at [asong@muse.ai](mailto:asong@muse.ai).

## Support

101Movies is a free, one-man project. If you'd like to help cover domain and Cloudflare hosting costs, voluntary tips are always appreciated:

| Asset | Network | Address |
| --- | --- | --- |
| **USDT** | TRC-20 (Tron) | `TGG6LrkjxzW59abKdNn5vvxRJ1o6njz2J2` |
| **ETH / BNB / USDT / USDC** | ERC-20, BEP-20, Arbitrum, Base, Polygon | `0xAbDc326f5181C6E2F0c9aF8606C7c3233F7e7b83` |
| **BTC** | Bitcoin | `bc1qwfawnunt8tx09ayg9z2z7xqhnf2g49f6egfa29` |

## License

[AGPL-3.0](LICENSE)
