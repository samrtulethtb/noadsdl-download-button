## 🔥 Free 1080p MP4 & 320 kbps MP3 right on the page — no ads, no popups, no redirects

<img src="https://raw.githubusercontent.com/samrtulethtb/noadsdl-download-button/main/media/youtube-formats.png" alt="NoAdsDL on a YouTube watch page: the Download button on the video and the panel with real MP4 qualities and MP3 bitrates with file sizes" width="430">

Hover any video or click **⬇ Download**, pick a quality with its real file size,
and save straight to your browser. **Free up to 1080p Full HD MP4 (500 MB) and
320 kbps MP3 (100 MB)**: no account, no converter sites, no countdowns, and you
never leave the page.

**11 sites:** YouTube (videos, Shorts, MP3) · TikTok · Instagram · X / Twitter ·
Facebook · Reddit · OK.ru · Odysee · SoundCloud (MP3) · Bandcamp (MP3) ·
Mixcloud (MP3)

Every site above was checked with a real download through NoAdsDL on
2026-12-09: video info, download job, file. YouTube playlists and live streams
open NoAdsDL's own page instead.

### Why this one

- 🚫 **No ads, no redirects.** NoAdsDL is its own download service, not a
  front for other converter sites. The script talks only to noadsdl.com
  (`@connect`), lists the formats there, runs the job there and hands you the
  file. No popups, no fake download buttons, no captcha pages. The source is
  readable and unminified, so you can check.
- 🎯 **Real quality, real size.** MP4 qualities and MP3 at 128 / 256 / 320
  kbps, each with the file size NoAdsDL estimates (shown only when it has an
  estimate). Nothing is invented.
- 📊 **Progress you can trust.** Queue → Download → Process → Ready. A real
  percentage while NoAdsDL downloads; while it merges or converts, or has
  nothing to report yet, the bar says "working" instead of faking a number.
- ⬇️ **A Download button on every video** (with a mouse): the YouTube player,
  home, search and sidebar thumbnails, videos in X, Reddit, Instagram and
  Facebook feeds, TikTok, OK.ru and Odysee thumbnails. It opens that exact
  clip. Switch it off from your userscript manager's menu, or pick **subtle
  mode** there: just a small icon on videos.
- 📜 **Works while you scroll.** On TikTok's For You feed and X timelines the
  button takes the clip on screen, briefly outlined.
- 📱 **Phone-friendly.** A round button you can drag anywhere and a bottom
  sheet with big touch targets.
- 🌍 **In your language.** The panel follows your browser: English, 简体中文,
  繁體中文, Русский, Українська, Español, Português, Français, Deutsch,
  Italiano, Polski, Türkçe, Bahasa Indonesia, Tiếng Việt, 日本語, 한국어.
- 🧭 **Stays out of your way.** Close the panel mid-download and it keeps
  going; the button shows the percentage. Minimize it to a dot or drag it
  elsewhere.
- 🤝 **Plays well with other downloader scripts.** Its own storage, ids and
  menu entry; its buttons step aside for another script's button.

<img src="https://raw.githubusercontent.com/samrtulethtb/noadsdl-download-button/main/media/youtube-progress.png" alt="Live download progress with percentage" width="430">

Also works without installing at [noadsdl.com](https://noadsdl.com/).

### ▶️ Try it

After installing, open one of these public pages and click **Download**:

| Site | Example |
|---|---|
| YouTube | https://www.youtube.com/watch?v=jNQXAC9IVRw |
| OK.ru | https://ok.ru/video/3568183087575 |
| Odysee | https://odysee.com/@gardeningincanada:b/plants-i-will-never-grow-again.-the:e |
| Bandcamp (MP3) | https://benprunty.bandcamp.com/track/lanius-battle |
| SoundCloud (MP3) | https://soundcloud.com/ethmusic/lostin-powers-she-so-heavy |

### Free and Supporter (disclosed as `@antifeature payment`)

Most downloads are **free**, up to 1080p. Higher resolutions and files over the
free size limits (500 MB video, 100 MB MP3) need a paid
[NoAdsDL Supporter pass](https://noadsdl.com/supporter). Those choices are shown
with a 🔒 and never started for a free session. A Supporter session activated on
noadsdl.com in the same browser is used when your userscript manager sends
noadsdl.com cookies with its requests; otherwise use **Open on NoAdsDL** in the
panel, where your Supporter access works as usual. After you open the Supporter
page from the panel, coming back to the tab lists the formats again, so a pass
bought there shows at once (or tap **Already paid? Refresh**).

### Privacy

- Talks **only to noadsdl.com** (`@connect noadsdl.com`), and to
  `dl.noadsdl.com` when you follow a Supporter download.
- **Nothing is sent until you click Download.** Then only the public link of
  that one video (the page's own, the one whose button you clicked, or on a feed
  the clip on screen) goes to noadsdl.com to list formats and run the job. Clips
  you merely scroll past or point at are never looked up.
- Each request carries a fixed label, `X-NoAdsDL-Client: userscript`, and
  nothing about you.
- No analytics, ads or tracking code in the script. It stores only whether you
  minimized the button, where you dragged it, whether the buttons on videos
  and subtle mode are on, and a count of saved files.
- Readable, unminified source (MIT).

### Good to know

- Files from NoAdsDL's free downloads are one-shot: the server removes a file
  once your browser has it. If a save did not start, **Didn't start? Get the file
  again** runs a new job for the same quality; **Download another format** picks a
  different one.
- Private, login-only, paywalled or DRM content is not supported.
- Download only media you are allowed to save.

Problems or ideas? [noadsdl.com/contact](https://noadsdl.com/contact)
