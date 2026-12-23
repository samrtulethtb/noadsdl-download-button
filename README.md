# NoAdsDL Video Downloader (userscript)

Download videos as **MP4** and audio as **MP3** without leaving the page.
Open the panel, pick a real quality with its file size, watch the live
progress, and the file goes straight to your browser's downloads. Powered by
[NoAdsDL](https://noadsdl.com/): no ads, no redirects, no converter sites.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or
   [Violentmonkey](https://violentmonkey.github.io/).
2. Install the userscript from
   [Greasy Fork](https://greasyfork.org/scripts/610011) (updates arrive
   automatically) or from a mirror:
   - [GitHub raw](https://raw.githubusercontent.com/samrtulethtb/noadsdl-download-button/main/noadsdl-download-button.user.js)
   - [GitLab raw](https://gitlab.com/smartulethtb/noadsdl-download-button/-/raw/main/noadsdl-download-button.user.js)

## What you get

- **In-page downloads**: a small NoAdsDL button sits in the corner of supported
  media pages. Choose a format and the file is saved without opening a new tab.
- **A button on every video** (with a mouse): pointing at a video or a
  thumbnail shows a ⬇ Download button on it that opens that exact clip:
  YouTube's player and its home, search and sidebar thumbnails, videos in X,
  Reddit, Instagram and Facebook feeds, TikTok, OK.ru and Odysee thumbnails.
  "NoAdsDL: turn the buttons on videos on/off" in the userscript manager's
  menu hides them.
- **Subtle mode** (off by default, in the same menu): the button on videos
  becomes a small icon and the corner button is hidden on pages with a video
  the icon works on. On other pages (playlist pages, audio, a video that
  can't be read) and on phones the corner button stays. A playlist link opened
  as a video (`/watch?...&list=...`) offers that video only; open the playlist's
  own page to get all of it.
- **Feeds too**: on TikTok's For You feed and X timelines the URL doesn't
  change while you scroll, so the button takes the clip on screen when you
  click it (it is briefly outlined). Nothing is looked up while you scroll.
- **Phone-friendly**: on small screens it is a round button you can drag to
  either side, and the formats open as a bottom sheet with big touch targets.
- **Real formats only**: every quality comes from the actual source, with
  NoAdsDL's size estimate when it has one. Nothing is invented.
- **Live progress**: Queue → Download → Process → Ready. NoAdsDL reports a real
  percentage while a download runs; when it reports nothing (merging, MP3
  conversion, the first seconds) the bar says so instead of showing a made-up
  number.
- **Close it any time**: the job keeps running, the button shows the
  percentage and the file is still saved when ready.
- **MP3 128 / 256 / 320 kbps** next to the MP4 qualities.
- **In your language**: the panel follows the browser's language (English,
  Simplified and Traditional Chinese, Russian, Ukrainian, Spanish,
  Portuguese, French, German, Italian, Polish, Turkish, Indonesian,
  Vietnamese, Japanese, Korean). Messages written by the NoAdsDL server stay
  as it sends them.
- **Minimize** to a small round button, or drag the button elsewhere; both
  are remembered.
- Falls back to opening the matching NoAdsDL page when your userscript manager
  does not provide `GM_xmlhttpRequest`.
- **Lives next to other downloader userscripts**: its stored values, element
  ids and menu entry are its own, and its buttons step aside for another
  downloader script's button.

## Supported sites

Each link opens that site's page on noadsdl.com, which also works without the
script (paste a link there). Every site below was checked on 2026-12-09 with a
real download through NoAdsDL (video info, job, file).

- YouTube videos — [YouTube video downloader](https://noadsdl.com/youtube-video-download-no-ads)
  and [YouTube to MP3](https://noadsdl.com/youtube-to-mp3). Mix/Radio links stay
  single-video downloads.
- YouTube Shorts — [YouTube Shorts downloader](https://noadsdl.com/youtube-shorts-downloader).
- YouTube playlists and live streams are not downloaded in the panel: they
  open NoAdsDL's own page ([playlist downloader](https://noadsdl.com/youtube-playlist-downloader)).
- TikTok videos and mobile shortlinks — [TikTok video downloader](https://noadsdl.com/tiktok-video-download-no-ads).
- Instagram Reels and media posts — [Instagram video downloader](https://noadsdl.com/instagram-video-download-no-ads).
- Public Facebook video and Reel pages — [Facebook video downloader](https://noadsdl.com/facebook-video-downloader).
- Reddit video posts and direct `redd.it` media links — [Reddit video downloader](https://noadsdl.com/reddit-video-downloader).
- X/Twitter status pages containing media — [Twitter/X video downloader](https://noadsdl.com/twitter-video-downloader).
- SoundCloud tracks (MP3) — [SoundCloud to MP3](https://noadsdl.com/soundcloud-to-mp3).
- OK.ru and Odysee video pages, plus Bandcamp tracks and Mixcloud shows as
  MP3 — the [universal video downloader](https://noadsdl.com/universal-video-download-no-ads).

Not included because NoAdsDL did not pass the same real-download check for
them on that day: Vimeo, Twitch, Pinterest, Bluesky, Streamable, Imgur,
Rutube, Dailymotion, Bilibili and 9GAG.

Feeds: TikTok For You/Following and X timelines use the on-screen-clip
detection; the same is enabled for Reddit, Instagram, Facebook and SoundCloud
(now-playing track). On TikTok's mobile website some userscript managers
can't read which clip is playing; the panel then asks you to paste the clip's
link (Share → Copy link). YouTube, profiles and search pages show no feed
button: opening a video there changes the URL, and that page gets the button.

## Free and Supporter

Most downloads are free, up to 1080p. Higher resolutions and files over the
free size limits (500 MB video, 100 MB MP3) need a paid
[NoAdsDL Supporter pass](https://noadsdl.com/supporter); the panel shows those
choices with a lock and never starts them for a free session. This is
declared as `@antifeature payment` (on OpenUserJS, which has no `payment`
category, as `@antifeature membership`). A Supporter session activated on
noadsdl.com in the same browser is used when your userscript manager sends
noadsdl.com cookies with its requests; otherwise use **Open on NoAdsDL** in the
panel, where your Supporter access works as usual. After you open the Supporter
page from the panel, coming back to the tab lists the same link's formats again
(for up to 2 hours), so a pass bought there shows at once; **Already paid?
Refresh** does the same by hand.

NoAdsDL's free downloads are one-shot: once the browser has received a file, the server
removes it, so the panel never asks for the same file twice: **Download another
format** and **Didn't start? Get the file again** both start a new job.

## Privacy and permissions

- `@grant GM_xmlhttpRequest` (+ `GM.xmlHttpRequest`) with `@connect noadsdl.com`
  and `@connect dl.noadsdl.com`: requests go to noadsdl.com, and to
  dl.noadsdl.com only to follow a Supporter download. `@grant
  GM_registerMenuCommand` adds the on/off switch for the buttons on videos.
- **Nothing is sent until you open the panel.** Then one public media URL is
  sent to noadsdl.com to list its formats: the page's own, the one whose
  button you clicked, or on a feed the clip on screen (read from the page
  when you click). Choosing a format starts the job and polls its status
  every 2 seconds. Clips you merely scroll past are never looked up.
- Each request to noadsdl.com carries the header `X-NoAdsDL-Client: userscript`.
  It is a fixed label that tells NoAdsDL the call came from this script; it
  contains nothing about you. If NoAdsDL asks for its page token, the script
  fetches it once from `/api/page-token` and repeats the request once.
- Requests may carry your normal noadsdl.com cookies (your userscript manager
  decides), which is how an active Supporter session can be recognised. The
  script itself stores no key, cookie or history; only whether you minimized
  the button, where you dragged it, whether the buttons on videos
  and subtle mode are on,
  and a count of saved files for the rating note (once the script has a
  Greasy Fork page: after 3 files, and once more after 15 if you chose "Not
  now"). All keys start with `noadsdl.` (`GM_getValue`/`GM_setValue`).
- No analytics, ads or tracking code in the script. The DOM is built with
  text nodes only (no `innerHTML`), inside a Shadow DOM.
- Links use `noopener`, `noreferrer` and `referrerPolicy="no-referrer"`.

The script does not bypass logins, private-media controls, paywalls or DRM.
Download only media you are allowed to save.

## Development

```sh
npm test                 # syntax + logic suite, no dependencies
npm install
CHROME_BIN=/path/to/chrome npm run test:browser   # mocked browser checks
```

The browser suite fulfils every page and NoAdsDL API answer in-process; it does
not contact media sites or NoAdsDL. This repository is published from the
NoAdsDL source tree by `tools/userscript/publish.sh`.

## License

MIT
