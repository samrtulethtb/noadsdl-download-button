import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const SCRIPT = new URL("../noadsdl-download-button.user.js", import.meta.url);
const mod = require(SCRIPT.pathname);
const {pageFor, targetUrl, normalizeChoices, downloadParams, progressView, safeFileUrl, safeStatusPath, feedPageFor, readDock} = mod;

const page = (href) => pageFor(new URL(href));
const target = (href, output) => {
  const matched = page(href);
  return matched && targetUrl(matched, href, output);
};
const read = () => readFileSync(SCRIPT, "utf8");
const headerOf = (source) => source.slice(0, source.indexOf("// ==/UserScript=="));
const matchDomains = (header) => [...header.matchAll(/^\/\/ @match\s+\*:\/\/(?:\*\.)?([^/]+)\/\*$/gm)].map((m) => m[1]);

// One public media page per @match domain (shared by two tests).
const SAMPLE = {
  "youtube.com": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtu.be": "https://youtu.be/dQw4w9WgXcQ",
  "youtube-nocookie.com": "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "tiktok.com": "https://www.tiktok.com/@u/video/1",
  "instagram.com": "https://www.instagram.com/reel/ABC_123/", "facebook.com": "https://www.facebook.com/reel/123456",
  "reddit.com": "https://www.reddit.com/r/v/comments/abc123/t/", "redd.it": "https://redd.it/abc123",
  "x.com": "https://x.com/u/status/1", "twitter.com": "https://twitter.com/u/status/1",
  "soundcloud.com": "https://soundcloud.com/artist/track", "odysee.com": "https://odysee.com/@a:b/c:e",
  "ok.ru": "https://ok.ru/video/3568183087575", "bandcamp.com": "https://benprunty.bandcamp.com/track/lanius-battle",
  "mixcloud.com": "https://www.mixcloud.com/dholbach/cryptkeeper/",
};

test("recognizes representative public media pages on every supported platform", () => {
  const cases = [
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "single"],
    ["https://music.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "single"],
    ["https://youtu.be/dQw4w9WgXcQ", "youtube", "single"],
    ["https://www.youtube.com/shorts/BDejsh5TVWM", "youtube", "short"],
    ["https://www.youtube.com/playlist?list=PL1234567890AB", "youtube", "playlist"],
    ["https://www.youtube.com/watch?v=abc123&list=PL1234567890AB", "youtube", "playlist"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "youtube", "single"],
    ["https://www.tiktok.com/@user/video/123456789", "tiktok", "single"],
    ["https://vm.tiktok.com/ZM6abc123/", "tiktok", "single"],
    ["https://www.instagram.com/reel/ABC_123/", "instagram", "single"],
    ["https://www.instagram.com/p/ABC_123/", "instagram", "single"],
    ["https://www.facebook.com/watch/?v=123456", "facebook", "single"],
    ["https://www.facebook.com/user/videos/123456/", "facebook", "single"],
    ["https://www.facebook.com/reel/123456", "facebook", "single"],
    ["https://www.reddit.com/r/videos/comments/abc123/title/", "reddit", "single"],
    ["https://redd.it/abc123", "reddit", "single"],
    ["https://v.redd.it/abc123", "reddit", "single"],
    ["https://x.com/user/status/123456789", "twitter", "single"],
    ["https://mobile.twitter.com/user/status/123456789", "twitter", "single"],
    ["https://soundcloud.com/artist/track", "soundcloud", "single"],
    ["https://on.soundcloud.com/AbCdE", "soundcloud", "single"],
  ];
  for (const [href, platform, workflow] of cases) {
    assert.deepEqual([page(href)?.platform, page(href)?.workflow], [platform, workflow], href);
  }
});

test("does not appear on listings, profiles, unsupported content, or lookalike hosts", () => {
  for (const href of [
    "https://www.youtube.com/",
    "https://www.youtube.com/results?search_query=test",
    "https://www.youtube.com/@creator/videos",
    "https://www.tiktok.com/@creator",
    "https://www.instagram.com/creator/",
    "https://www.facebook.com/creator",
    "https://www.reddit.com/r/videos/",
    "https://www.reddit.com/gallery/abc123",
    "https://x.com/home",
    "https://x.com/user",
    "https://soundcloud.com/artist",
    "https://soundcloud.com/artist/sets/album",
    "https://evil-youtube.com/watch?v=abc123",
    "https://youtube.com.attacker.example/watch?v=abc123",
    "https://nottiktok.com/@user/video/123",
  ]) assert.equal(page(href), null, href);
});

test("sites whose live end-to-end check failed on 2026-12-09 are not matched", () => {
  // Vimeo (login needed), Twitch, Pinterest, Bluesky, Streamable, Imgur, Rutube (no formats listed),
  // Dailymotion, Bilibili (source refused), 9GAG (audio only).
  for (const href of [
    "https://vimeo.com/123456789", "https://player.vimeo.com/video/123456789",
    "https://clips.twitch.tv/FaintLightGullWholeWheat", "https://www.twitch.tv/videos/2000000000",
    "https://www.pinterest.com/pin/664281013778109217/", "https://streamable.com/dnd1",
    "https://bsky.app/profile/bsky.app/post/3l3vgf77uco2g", "https://imgur.com/A61SaA1",
    "https://rutube.ru/video/3eac3b4561676c17df9132a9a1e62e3e/", "https://www.dailymotion.com/video/x5kesuj",
    "https://www.bilibili.com/video/BV13x41117TL", "https://9gag.com/gag/ae5Ag7B",
  ]) assert.equal(page(href), null, href);
});

test("YouTube Mix and Radio remain single-video workflows", () => {
  for (const href of [
    "https://www.youtube.com/watch?v=abc123&list=RDabc123",
    "https://www.youtube.com/watch?v=abc123&list=RDabc123&start_radio=1",
    "https://www.youtube.com/watch?v=abc123&list=ULabc123",
  ]) assert.equal(page(href)?.workflow, "single", href);
});

test("YouTube live links and playlists open the NoAdsDL page; they are never downloaded in the panel", () => {
  const live = page("https://www.youtube.com/live/AbCdEfGhIjK");
  assert.equal(live.workflow, "live");
  assert.equal(mod.siteOnly(live), true);
  assert.equal(mod.siteOnly(page("https://www.youtube.com/playlist?list=PL1234567890AB")), true);
  assert.equal(mod.siteOnly(page("https://www.youtube.com/watch?v=dQw4w9WgXcQ")), false);
  assert.equal(new URL(target("https://www.youtube.com/live/AbCdEfGhIjK", "mp4")).pathname, "/youtube-video-download-no-ads");
  // The hover button never offers a live or playlist link.
  assert.equal(mod.singleVideoUrl("https://www.youtube.com/live/AbCdEfGhIjK"), null);
  assert.equal(mod.singleVideoUrl("https://www.youtube.com/playlist?list=PLabcdefghijkl"), null);
});

test("universal sites: individual media pages only, routed to the universal page", () => {
  const positives = [
    ["https://odysee.com/@gardeningincanada:b/plants-i-will-never-grow-again.-the:e", "odysee", "mp4"],
    ["https://ok.ru/video/3568183087575", "okru", "mp4"],
    ["https://benprunty.bandcamp.com/track/lanius-battle", "bandcamp", "mp3"],
    ["https://www.mixcloud.com/dholbach/cryptkeeper/", "mixcloud", "mp3"],
  ];
  for (const [href, platform, first] of positives) {
    const matched = page(href);
    assert.equal(matched?.platform, platform, href);
    assert.equal(matched.outputs[0], first, href);
    const parsed = new URL(targetUrl(matched, href, first));
    assert.equal(parsed.pathname, "/universal-video-download-no-ads", href);
    assert.equal(parsed.searchParams.get("url"), href, href);
    assert.equal(parsed.searchParams.has("prefer"), false, href);
  }
  assert.equal(page("https://benprunty.bandcamp.com/track/lanius-battle").outputs.includes("mp4"), false);
  for (const href of [
    "https://bandcamp.com/track/x", "https://adrianvonziegler.bandcamp.com/", "https://www.mixcloud.com/discover/jazz/",
    "https://www.mixcloud.com/dholbach/favorites/", "https://ok.ru/", "https://odysee.com/", "https://odysee.com/@someone",
  ]) assert.equal(page(href), null, href);
});

test("every @match domain has functionality (Greasy Fork rule)", () => {
  const domains = matchDomains(headerOf(read()));
  assert.deepEqual([...domains].sort(), Object.keys(SAMPLE).sort());
  for (const domain of domains) assert.ok(page(SAMPLE[domain]), domain);
});

test("routes each output to NoAdsDL's own pages, which take only ?url=", () => {
  const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  assert.equal(new URL(target(youtube, "mp4")).pathname, "/youtube-video-download-no-ads");
  assert.equal(new URL(target(youtube, "mp3")).pathname, "/youtube-to-mp3");
  const shorts = "https://www.youtube.com/shorts/BDejsh5TVWM";
  assert.equal(new URL(target(shorts, "mp3")).pathname, "/youtube-shorts-downloader");
  assert.equal(new URL(target(shorts, "mp4")).pathname, "/youtube-shorts-downloader");
  const expected = [
    ["https://www.tiktok.com/@user/video/123456789", "/tiktok-video-download-no-ads"],
    ["https://www.instagram.com/reel/ABC_123/", "/instagram-video-download-no-ads"],
    ["https://www.facebook.com/reel/123456", "/facebook-video-downloader"],
    ["https://www.reddit.com/r/videos/comments/abc123/title/", "/reddit-video-downloader"],
    ["https://x.com/user/status/123456789", "/twitter-video-downloader"],
  ];
  for (const [href, path] of expected) {
    for (const output of ["mp4", "mp3"]) {
      const parsed = new URL(target(href, output));
      assert.equal(parsed.origin, "https://noadsdl.com", href);
      assert.equal(parsed.pathname, path, href);
      assert.deepEqual([...parsed.searchParams.keys()], ["url"], href);
    }
  }
  const soundcloud = "https://soundcloud.com/artist/track";
  assert.equal(new URL(target(soundcloud, "mp3")).pathname, "/soundcloud-to-mp3");
  assert.equal(target(soundcloud, "mp4"), null);
  // None of NoBsDL's page names exist on NoAdsDL.
  for (const href of [youtube, "https://www.tiktok.com/@user/video/123456789", "https://www.instagram.com/reel/ABC_123/", "https://x.com/user/status/1", soundcloud, SAMPLE["ok.ru"]]) {
    for (const output of ["mp4", "mp3"]) {
      const t = target(href, output);
      if (t) assert.doesNotMatch(new URL(t).pathname, /^\/(?:youtube|tiktok|instagram|x|universal)-downloader$/, href);
    }
  }
});

test("playlist links use the playlist workflow and canonical playlist URL", () => {
  const source = "https://www.youtube.com/watch?v=abc123&list=PL1234567890AB";
  const parsed = new URL(target(source, "playlist"));
  assert.equal(parsed.pathname, "/youtube-playlist-downloader");
  assert.equal(parsed.searchParams.get("prefer"), null);
  assert.equal(parsed.searchParams.get("url"), "https://www.youtube.com/playlist?list=PL1234567890AB");
});

test("all outgoing actions carry the source URL without inventing claims or tracking markers", () => {
  const source = "https://www.instagram.com/reel/ABC_123/?igshid=test";
  const parsed = new URL(target(source, "mp4"));
  assert.equal(parsed.origin, "https://noadsdl.com");
  assert.equal(parsed.searchParams.get("url"), source);
  assert.equal(parsed.searchParams.has("ref"), false);
  assert.equal(parsed.searchParams.has("utm_source"), false);
});

test("metadata grants exactly the in-page transport and talks only to noadsdl.com and dl.noadsdl.com", () => {
  const source = read();
  const header = headerOf(source);
  const grants = [...header.matchAll(/^\/\/ @grant\s+(\S+)$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(grants, ["GM.xmlHttpRequest", "GM_getValue", "GM_registerMenuCommand", "GM_setValue", "GM_xmlhttpRequest"]);
  assert.deepEqual([...header.matchAll(/^\/\/ @connect\s+(\S+)$/gm)].map((m) => m[1]), ["noadsdl.com", "dl.noadsdl.com"]);
  assert.match(header, /^\/\/ @noframes$/m);
  assert.match(header, /^\/\/ @version\s+1\.\d+\.\d+$/m);
  assert.match(header, /^\/\/ @namespace\s+https:\/\/noadsdl\.com\/$/m);
  assert.match(header, /^\/\/ @icon\s+https:\/\/noadsdl\.com\/static\/images\/icon-192x192\.png$/m);
  assert.match(header, /^\/\/ @homepageURL\s+https:\/\/noadsdl\.com\/$/m);
  assert.match(header, /^\/\/ @supportURL\s+https:\/\/noadsdl\.com\/contact$/m);
  // Paid Supporter formats are disclosed as Greasy Fork requires, with NoAdsDL's real terms.
  assert.match(header, /^\/\/ @antifeature\s+payment\s+\S/m);
  const anti = header.match(/^\/\/ @antifeature\s+payment\s+(.*)$/m)[1];
  for (const part of ["1080p", "500 MB video", "100 MB MP3", "NoAdsDL Supporter"]) assert.ok(anti.includes(part), part);
  // Page-side network APIs are never used directly; only the GM transport.
  assert.doesNotMatch(source, /new XMLHttpRequest|\bfetch\s*\(|navigator\.sendBeacon/);
  assert.match(source, /rel: "noopener noreferrer"/);
  assert.match(source, /referrerPolicy = "no-referrer"/);
  // DOM is built with textContent/attributes only (Trusted Types safe).
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  // No NoBsDL leftovers, no /apps link, never the analytics-session header.
  assert.doesNotMatch(source, /nobsdl|NoBsDL|NOBSDL/);
  assert.doesNotMatch(source, /\/apps\b/);
  assert.doesNotMatch(source, /X-NoAdsDL-Analytics/i);
});

test("metadata fits Greasy Fork's field limits in every locale", () => {
  // Greasy Fork rejects a sync when @name > 100 or @description > 500 chars
  // (seen live on 2.0.0). It counts characters (Ruby String#length in
  // Script::MAX_LENGTHS), so code points are what matter, emoji included.
  const header = headerOf(read());
  const fields = [...header.matchAll(/^\/\/ @(name|description)(:\S+)?\s+(.*)$/gm)];
  // Greasy Fork lists a script for a language when it has a name in it:
  // English plus every interface language except ug and ckb.
  assert.equal(fields.length, 80, "expected 40 names and 40 descriptions");
  for (const [, key, locale = "", value] of fields) {
    const limit = key === "name" ? 100 : 500;
    assert.ok([...value].length <= limit, `@${key}${locale} is ${[...value].length} chars`);
  }
  for (const locale of ["ro", "es", "pt-BR", "fr", "de", "ru", "tr", "id", "ja", "zh-CN", "zh-TW", "nl", "cs", "th", "he", "pt", "ar", "ka", "eo", "mr", "ne"]) {
    assert.match(header, new RegExp(`^// @name:${locale}\\s+\\S`, "m"), locale);
    assert.match(header, new RegExp(`^// @description:${locale}\\s+\\S`, "m"), locale);
  }
});

test("listing copy makes only allowed claims", () => {
  const source = read();
  assert.doesNotMatch(source, /no watermark|watermark-free|without watermark/i);
  assert.doesNotMatch(source, /free 4K|4K free|unlimited/i);
  const listing = readFileSync(new URL("GREASYFORK_LISTING.md", SCRIPT), "utf8");
  assert.doesNotMatch(listing, /no watermark|watermark-free|without watermark|free 4K|4K free|unlimited/i);
  assert.doesNotMatch(listing, /nobsdl|nsfwdl/i);
  const readme = readFileSync(new URL("README.md", SCRIPT), "utf8");
  assert.doesNotMatch(readme, /no watermark|watermark-free|without watermark|free 4K|4K free|unlimited|nobsdl|nsfwdl/i);
});

test("1.0.1 listing: every title leads with the fire, says Free, 1080p, no ads and names the big sites; descriptions state the free limits", () => {
  const header = headerOf(read());
  assert.match(header, /^\/\/ @name\s+🔥 Free All-in-One Video & MP3 Downloader – YouTube, TikTok, Instagram, X & More ⚡ 1080p, No Ads$/m);
  assert.match(header, /^\/\/ @description\s+⚡ Free 1080p MP4 & 320kbps MP3 downloader right on the page in 2 clicks — no ads, no popups, no converter sites, no redirects\./m);
  const names = [...header.matchAll(/^\/\/ @name(?::\S+)?\s+(.*)$/gm)].map((m) => m[1]);
  assert.equal(names.length, 40);
  for (const name of names) {
    assert.ok(name.startsWith("🔥") && name.includes("⚡") && name.includes("1080p"), name);
    for (const site of ["YouTube", "TikTok", "Instagram", "X"]) assert.ok(name.includes(site), `${site}: ${name}`);
  }
  const descs = [...header.matchAll(/^\/\/ @description(?::\S+)?\s+(.*)$/gm)].map((m) => m[1]);
  assert.equal(descs.length, 40);
  for (const d of descs) {
    assert.ok(d.startsWith("⚡"), d);
    assert.ok(d.includes("MP3") && d.includes("MP4") && d.includes("Supporter") && d.includes("4K") && d.includes("1080p"), d);
    assert.ok(d.includes("500") && d.includes("100"), d);
  }
  // The free limits the description states are the ones the code enforces.
  const source = read();
  assert.match(source, /FREE_LIMIT_DEFAULT_MB = 500;/);
  assert.match(source, /FREE_MP3_LIMIT_MB = 100;/);
  assert.match(source, /FREE_LIMIT_MARGIN = 1\.1;/);
});

test("site counts: every description names exactly the platforms the script serves; the listing count matches", () => {
  // Distinct platforms behind the @match domains (youtu.be is YouTube, redd.it is Reddit...).
  const header = headerOf(read());
  const platforms = new Set(matchDomains(header).map((d) => page(SAMPLE[d]).platform));
  const sites = ["YouTube", "TikTok", "Instagram", "X/Twitter", "Facebook", "Reddit", "SoundCloud", "OK.ru", "Odysee", "Bandcamp", "Mixcloud"];
  assert.equal(sites.length, platforms.size);
  const descs = [...header.matchAll(/^\/\/ @description(?::\S+)?\s+(.*)$/gm)].map((m) => m[1]);
  for (const d of descs) for (const site of sites) assert.ok(d.includes(site), `${site}: ${d}`);
  const listing = readFileSync(new URL("GREASYFORK_LISTING.md", SCRIPT), "utf8");
  assert.equal(Number(listing.match(/\*\*(\d+) sites:\*\*/)[1]), platforms.size);
  // One short link to the site, no block of deep links, no plain-http links.
  assert.match(listing, /^Also works without installing at \[noadsdl\.com\]\(https:\/\/noadsdl\.com\/\)\.$/m);
  assert.equal((listing.match(/noadsdl\.com\/[a-z][^)\s\]]*/g) || []).filter((l) => !/supporter|contact/.test(l)).length, 0);
  assert.doesNotMatch(listing, /http:\/\//);
});

test("YouTube-style dictionaries: free video, Supporter video, MP3 bitrates; NoAdsDL string sizes are parsed", () => {
  const data = {
    is_supporter: false, free_limit_mb: 500,
    video_formats: {"480p MP4": {format_id: "480", size_mb: "~26.9"}, "1080p MP4": {format_id: "1080", size_mb: "~214.5"}},
    supporter_video_formats: {"2160p MP4": {format_id: "2160", size_mb: "~900.1"}},
    audio_formats: {"128 kbps MP3": {format_id: null, bitrate: 128, size_mb: 3.3}, "320 kbps MP3": {format_id: null, bitrate: 320, size_mb: 8.2}, "192 kbps MP3": {bitrate: 192, size_mb: 5}},
  };
  const free = normalizeChoices(data);
  assert.deepEqual(free.map((c) => [c.title, c.family, c.sizeMb, c.locked]), [
    ["480p", "video", 26.9, false], ["1080p", "video", 214.5, false], ["2160p", "video", 900.1, true],
    ["128 kbps", "audio", 3.3, false], ["320 kbps", "audio", 8.2, false],
  ]);
  assert.equal(normalizeChoices(Object.assign({}, data, {is_supporter: true})).some((c) => c.locked), false);
  assert.equal(downloadParams(free[1], "https://www.youtube.com/watch?v=x"), "/download?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dx&format=mp4&async=1&format_id=1080");
  assert.match(downloadParams(free[3], "u"), /format=mp3&async=1&audio_bitrate=128$/);
  assert.doesNotMatch(downloadParams(free[3], "u"), /prefer|intent|yt_choice/);
});

test("sizes: \"~12.3\" and plain numbers are read, \"?\" and junk stay unknown (no size, no size lock)", () => {
  const {parseSizeMb} = mod;
  assert.equal(parseSizeMb("~12.3"), 12.3);
  assert.equal(parseSizeMb("~340.3"), 340.3);
  assert.equal(parseSizeMb(0.7), 0.7);
  assert.equal(parseSizeMb("?"), null);
  assert.equal(parseSizeMb(""), null);
  assert.equal(parseSizeMb(null), null);
  assert.equal(parseSizeMb(undefined), null);
  assert.equal(parseSizeMb("~0"), null);
  assert.equal(parseSizeMb(-5), null);
  const choices = normalizeChoices({video_formats: {"720p MP4": {format_id: "720", size_mb: "?"}}, is_supporter: false});
  assert.equal(choices[0].sizeMb, null);
  assert.equal(choices[0].locked, false);
  assert.equal(mod.formatSize(choices[0].sizeMb), "");
  assert.equal(mod.formatSize(12.34), "~12 MB");
  assert.equal(mod.formatSize(3.26), "~3.3 MB");
});

test("free video over the free limit + 10 % is locked exactly as the site locks it; MP3 over 100 MB too", () => {
  const video = (mb, extra) => normalizeChoices(Object.assign({
    is_supporter: false, free_limit_mb: 500, video_formats: {"1080p MP4": {format_id: "1080", size_mb: "~" + mb}},
  }, extra))[0];
  assert.equal(video(550).locked, false, "550 = limit x 1.10 is still free");
  assert.equal(video(550.1).locked, true);
  assert.equal(video(1200).locked, true);
  assert.equal(video(499).locked, false);
  // The limit comes from the server (a lower limit in some countries); 500 when it is missing.
  assert.equal(video(300, {free_limit_mb: 200}).locked, true);
  assert.equal(video(220, {free_limit_mb: 200}).locked, false);
  assert.equal(video(221, {free_limit_mb: 200}).locked, true);
  assert.equal(video(551, {free_limit_mb: undefined}).locked, true);
  assert.equal(video(540, {free_limit_mb: undefined}).locked, false);
  // A Supporter session is never locked.
  assert.equal(video(1200, {is_supporter: true}).locked, false);
  const audio = (mb, premium) => normalizeChoices({is_supporter: !!premium, audio_formats: {a: {bitrate: 320, size_mb: mb}}})[0];
  assert.equal(audio(100).locked, false);
  assert.equal(audio(100.1).locked, true);
  assert.equal(audio(180).locked, true);
  assert.equal(audio(180, true).locked, false);
  assert.equal(audio(7).locked, false);
  // Locked choices keep their size (shown) and are listed with the unlocked ones, sorted.
  const mixed = normalizeChoices({
    is_supporter: false, free_limit_mb: 500,
    video_formats: {"1080p MP4": {format_id: "1080", size_mb: "~700"}, "480p MP4": {format_id: "480", size_mb: "~20"}},
  });
  assert.deepEqual(mixed.map((c) => [c.title, c.locked, c.sizeMb]), [["480p", false, 20], ["1080p", true, 700]]);
});

test("a direct file without a height list has an empty format_id: it is offered and sent without one", () => {
  const choices = normalizeChoices({is_supporter: false, video_formats: {"HD Video (direct)": {format_id: "", resolution: "?", size_mb: "?", bitrate: null}}});
  assert.equal(choices.length, 1);
  assert.equal(choices[0].title, "HD Video (direct)");
  assert.doesNotMatch(downloadParams(choices[0], "u"), /format_id/);
});

test("progress text shows measured numbers only", () => {
  const MB = 1024 * 1024;
  assert.deepEqual(progressView("downloading", {downloaded_bytes: 50 * MB, total_bytes: 200 * MB, fraction: 0.25, speed_bps: 5 * MB, eta_seconds: 30}, 9, "YouTube", "mp4"),
    {mode: "measured", fraction: 0.25, text: "25% · 50.0 MB of 200 MB · 5.0 MB/s · ~30s left", step: 1});
  assert.equal(progressView("connecting", null, 1, "YouTube", "mp4").text, "Connecting to YouTube…");
  assert.equal(progressView("connecting", null, 4, "TikTok", "mp4").text, "Connecting to TikTok… 4s");
  assert.equal(progressView("queued", null, 0, "X", "mp4").mode, "waiting");
  assert.equal(progressView("queued", {queue_position: 3}, 0, "X", "mp4").text, "Waiting for a free download slot… · #3");
  const conv = progressView("converting", {fraction: 1, encode_fraction: 0.64}, 3, "YouTube", "mp3");
  assert.deepEqual([conv.mode, conv.fraction, conv.text, conv.step], ["measured", 0.64, "Converting to MP3… 64%", 2]);
  assert.equal(progressView("merging", {fraction: 1}, 1, "YouTube", "mp4").mode, "working");
  assert.equal(progressView("ready", null, 0, "YouTube", "mp4").step, 3);
});

test("NoAdsDL free job progress: integer percent and video/audio/file/merge/convert phases", () => {
  const {normalizeStatus} = mod;
  // Nothing reported yet: honest indeterminate state, no invented percentage.
  const none = normalizeStatus({ok: true, status: "processing", job_id: "j", message: "Preparing MP4..."});
  assert.deepEqual(none, {phase: "downloading", progress: null});
  const idle = progressView(none.phase, none.progress, 5, "YouTube", "mp4");
  assert.deepEqual([idle.mode, idle.fraction, idle.text], ["waiting", null, "Downloading on NoAdsDL… 5s"]);
  for (const phase of ["video", "audio", "file"]) {
    const s = normalizeStatus({status: "processing", progress: 42, phase, message: "Downloading video... 12 of 80 MB"});
    assert.deepEqual(s, {phase: "downloading", progress: {fraction: 0.42}}, phase);
  }
  const view = progressView("downloading", {fraction: 0.42}, 7, "YouTube", "mp4");
  assert.deepEqual([view.mode, view.fraction, view.text, view.step], ["measured", 0.42, "Downloading on NoAdsDL… 42%", 1]);
  // Merging and converting report no real percent: a working bar, no number.
  const merge = normalizeStatus({status: "processing", progress: 97, phase: "merge"});
  assert.equal(merge.phase, "merging");
  assert.deepEqual(progressView(merge.phase, merge.progress, 3, "YouTube", "mp4").mode, "working");
  assert.equal(progressView(merge.phase, merge.progress, 3, "YouTube", "mp4").text, "Merging video and audio… 3s");
  const convert = normalizeStatus({status: "processing", progress: 96, phase: "convert"});
  assert.equal(convert.phase, "converting");
  const cv = progressView(convert.phase, convert.progress, 2, "YouTube", "mp3");
  assert.deepEqual([cv.mode, cv.fraction, cv.text], ["working", null, "Converting to MP3… 2s"]);
  // Odd values never become a percentage.
  assert.deepEqual(normalizeStatus({status: "processing", progress: 0}), {phase: "downloading", progress: null});
  assert.deepEqual(normalizeStatus({status: "processing", progress: "x"}), {phase: "downloading", progress: null});
  assert.deepEqual(normalizeStatus({status: "processing", progress: 250}).progress, {fraction: 1});
  assert.deepEqual(normalizeStatus(null), {phase: "downloading", progress: null});
});

test("NoAdsDL Supporter job status: queue, download numbers, merge and convert sentences", () => {
  const {normalizeStatus} = mod;
  const MB = 1024 * 1024;
  assert.deepEqual(normalizeStatus({status: "queued", phase: "queued", queue_position: 2, progress_percent: 0}), {phase: "queued", progress: {queue_position: 2}});
  assert.deepEqual(normalizeStatus({status: "queued", queue_position: null}), {phase: "queued", progress: null});
  const dl = normalizeStatus({status: "downloading", phase: "Downloading on the private Supporter backend", progress_percent: 37.5, downloaded_mb: 75, total_mb: 200, speed_bps: 5 * MB, eta: 25});
  assert.deepEqual(dl, {phase: "downloading", progress: {fraction: 0.375, downloaded_bytes: 75 * MB, total_bytes: 200 * MB, speed_bps: 5 * MB, eta_seconds: 25}});
  assert.equal(progressView(dl.phase, dl.progress, 4, "YouTube", "mp4").text, "37% · 75.0 MB of 200 MB · 5.0 MB/s · ~25s left");
  assert.deepEqual(normalizeStatus({status: "downloading", phase: "Starting download on the private Supporter backend", progress_percent: 0, downloaded_mb: 0, total_mb: 0, speed_bps: 0, eta: null}), {phase: "downloading", progress: null});
  assert.equal(normalizeStatus({status: "downloading", phase: "Merging video and audio (large files can take a minute or two)"}).phase, "merging");
  assert.equal(normalizeStatus({status: "downloading", phase: "Download finished, merging/finalizing file"}).phase, "merging");
  assert.equal(normalizeStatus({status: "downloading", phase: "Converting 3:30 of audio to MP3 (long audio can take a minute or two)"}).phase, "converting");
});

test("only same-service file and status links are ever followed: noadsdl.com paths and the dl.noadsdl.com Supporter links", () => {
  const id = "0123456789abcdef0123456789abcdef";
  assert.equal(safeFileUrl("/api/free-download/file/abcdef123456"), "https://noadsdl.com/api/free-download/file/abcdef123456");
  assert.equal(safeFileUrl("https://dl.noadsdl.com/file/" + id), "https://dl.noadsdl.com/file/" + id);
  for (const bad of [
    "https://evil.example/x", "//evil.example/api/free-download/file/abcdef123456", "/api/free-download/file/../admin", "/d/token", "",
    "https://dl.noadsdl.com.evil.example/file/" + id, "http://dl.noadsdl.com/file/" + id, "https://dl.noadsdl.com/file/" + id + "?x=1",
    "https://dl.noadsdl.com/file/../admin", "https://noadsdl.com/file/" + id, "https://dl.noadsdl.com:8443/file/" + id,
    "https://dl.noadsdl.com/status/" + id, "https://user@dl.noadsdl.com/file/" + id, "https://dl.nobsdl.com/file/" + id,
  ]) assert.equal(safeFileUrl(bad), null, bad);
  assert.equal(safeStatusPath("/api/free-download/status/abcdef123456"), "/api/free-download/status/abcdef123456");
  assert.equal(safeStatusPath("https://dl.noadsdl.com/status/" + id), "https://dl.noadsdl.com/status/" + id);
  for (const bad of [
    "https://evil.example/api/free-download/status/abcdef123456", "https://dl.noadsdl.com/file/" + id, "https://dl.noadsdl.com/status/" + id + "/x",
    "http://dl.noadsdl.com/status/" + id, "https://dl.noadsdl.com.evil.example/status/" + id, "https://noadsdl.com/status/" + id, "/status/" + id, "",
  ]) assert.equal(safeStatusPath(bad), null, bad);
  // The request builder only sends a path to noadsdl.com or one accepted status link.
  assert.equal(mod.requestUrl("/api/video-info?url=x"), "https://noadsdl.com/api/video-info?url=x");
  assert.equal(mod.requestUrl("https://dl.noadsdl.com/status/" + id), "https://dl.noadsdl.com/status/" + id);
  for (const bad of ["https://evil.example/x", "//evil.example/x", "https://dl.noadsdl.com/file/" + id, ""]) assert.equal(mod.requestUrl(bad), null, bad);
});

// A fake GM_xmlhttpRequest: answers come from `script`, every request is recorded.
function fakeGm(script) {
  const requests = [];
  globalThis.GM_xmlhttpRequest = (opts) => {
    requests.push({url: opts.url, headers: opts.headers});
    const answer = script(opts.url, requests.length);
    setImmediate(() => opts.onload({status: answer.status, responseText: JSON.stringify(answer.body)}));
  };
  return requests;
}

test("every request to noadsdl.com carries X-NoAdsDL-Client: userscript and never the analytics-session header", async () => {
  const requests = fakeGm(() => ({status: 200, body: {ok: true}}));
  try {
    await mod.apiGet("/api/video-info?url=x", 1000);
    await mod.apiGet("/download?url=x&format=mp4&async=1", 1000);
    await mod.apiGet("/api/free-download/status/abcdef123456", 1000);
    await mod.apiGet("https://dl.noadsdl.com/status/0123456789abcdef0123456789abcdef", 1000);
    assert.equal(requests.length, 4);
    for (const r of requests.slice(0, 3)) {
      assert.equal(r.headers["X-NoAdsDL-Client"], "userscript", r.url);
      assert.equal(Object.keys(r.headers).some((h) => /analytics/i.test(h)), false, r.url);
    }
    // The Supporter download server gets no extra header.
    assert.equal(requests[3].url.startsWith("https://dl.noadsdl.com/status/"), true);
    assert.equal(requests[3].headers["X-NoAdsDL-Client"], undefined);
    // A link that is not allowed is refused before any request.
    await assert.rejects(() => mod.apiGet("https://evil.example/x", 1000), /unexpected answer/);
    assert.equal(requests.length, 4);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
});

test("page-token error: fetch /api/page-token once, retry the request once", async () => {
  const pageTokenBody = {status: "error", error: "page_token", detail: "Please use the website: open noadsdl.com in your browser and try again.",
    message: "Please use the website: open noadsdl.com in your browser and try again.", expected: true, supporter_cta: false, suggested_action: "use_website"};
  let tokenIssued = false;
  const requests = fakeGm((url) => {
    if (url.endsWith("/api/page-token")) { tokenIssued = true; return {status: 200, body: {ok: true, ttl: 7200}}; }
    return tokenIssued ? {status: 200, body: {success: true, title: "T"}} : {status: 403, body: pageTokenBody};
  });
  try {
    const data = await mod.apiGetWithToken("/api/video-info?url=x", 1000);
    assert.equal(data.title, "T");
    assert.deepEqual(requests.map((r) => new URL(r.url).pathname), ["/api/video-info", "/api/page-token", "/api/video-info"]);
    assert.equal(requests.every((r) => r.headers["X-NoAdsDL-Client"] === "userscript"), true);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
  // Still refused after the token: one retry only, then the server's message.
  const again = fakeGm((url) => (url.endsWith("/api/page-token") ? {status: 200, body: {ok: true}} : {status: 403, body: pageTokenBody}));
  try {
    await assert.rejects(() => mod.apiGetWithToken("/download?url=x", 1000), (error) => error.pageToken === true && /open noadsdl\.com/.test(error.message));
    assert.deepEqual(again.map((r) => new URL(r.url).pathname), ["/download", "/api/page-token", "/download"]);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
  // Token endpoint down: the original error is reported, no loop.
  const down = fakeGm((url) => (url.endsWith("/api/page-token") ? {status: 500, body: {}} : {status: 403, body: pageTokenBody}));
  try {
    await assert.rejects(() => mod.apiGetWithToken("/download?url=x", 1000), (error) => error.pageToken === true);
    assert.equal(down.length, 2);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
  // Other 403s (blocked network) and other errors never trigger the token call.
  const other = fakeGm(() => ({status: 403, body: {status: "error", error: "blocked_network", message: "Downloads from this network are not available.", supporter_cta: false}}));
  try {
    await assert.rejects(() => mod.apiGetWithToken("/download?url=x", 1000), (error) => !error.pageToken);
    assert.equal(other.length, 1);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
});

test("errors: status-200 job errors, locked formats and stale formats keep their meaning", async () => {
  const run = async (status, body) => {
    fakeGm(() => ({status, body}));
    try { return await mod.apiGet("/download?url=x", 1000).then(() => null, (e) => e); } finally { delete globalThis.GM_xmlhttpRequest; }
  };
  const jobError = await run(200, {ok: false, status: "error", error: "size_limit_protection", message: "This file is about 900MB, over the free limit.", supporter_cta: true});
  assert.match(jobError.message, /over the free limit/);
  assert.equal(jobError.supporterCta, true);
  const stale = await run(409, {error: "format_unavailable", detail: "This exact format is not available anymore. Please choose another quality.", suggested_action: "retry_format"});
  assert.equal(stale.refreshFormats, true);
  const locked = await run(403, {error: "locked_format", message: "This quality needs a Supporter pass.", locked_format: true});
  assert.equal(locked.supporterCta, true);
  assert.equal(locked.pageToken, false);
  const supporterError = await run(200, {status: "error", error: "Download failed", file_id: "f"});
  assert.match(supporterError.message, /Download failed/);
  const geo = await run(451, {});
  assert.match(geo.message, /isn’t available in your country/);
  const limited = await run(429, {error: "daily_cap", message: "You reached today’s free limit."});
  assert.equal(limited.retryable, true);
});

test("a 2xx answer that is not a JSON object is a retryable \"unexpected answer\", never an empty success (1.0.1)", async () => {
  const raw = (status, text) => {
    globalThis.GM_xmlhttpRequest = (opts) => setImmediate(() => opts.onload({status, responseText: text}));
  };
  try {
    for (const text of ["<html>Captive portal</html>", "", "null", "[]", "42", "\"ok\""]) {
      raw(200, text);
      await assert.rejects(() => mod.apiGet("/api/video-info?url=x", 1000), (e) => e.retryable === true && e.status === 0 && /unexpected answer\. Try again\./.test(e.message), JSON.stringify(text));
    }
    // A real object still resolves; a non-2xx HTML page is still the server error it was.
    raw(200, "{}");
    assert.deepEqual(await mod.apiGet("/api/video-info?url=x", 1000), {});
    raw(502, "<html>Bad gateway</html>");
    await assert.rejects(() => mod.apiGet("/api/video-info?url=x", 1000), (e) => e.retryable === true && e.status === 502);
  } finally {
    delete globalThis.GM_xmlhttpRequest;
  }
});

test("progress while a job runs: phases and the measured fraction never go back; no progress clears a stale queue position (1.0.1)", () => {
  const {mergeProgress} = mod;
  let state = mergeProgress("requesting", null, "queued", {queue_position: 3});
  assert.deepEqual(state, {phase: "queued", progress: {queue_position: 3}});
  // The queue position is gone: no frozen "#3".
  state = mergeProgress(state.phase, state.progress, "queued", null);
  assert.deepEqual(state, {phase: "queued", progress: null});
  // Queued -> downloading without numbers: the queue entry does not carry over.
  state = mergeProgress("queued", {queue_position: 2}, "downloading", null);
  assert.deepEqual(state, {phase: "downloading", progress: null});
  // A measured fraction never goes back, and a poll with no number in the same phase keeps it.
  state = mergeProgress("downloading", {fraction: 0.5}, "downloading", {fraction: 0.4});
  assert.equal(state.progress.fraction, 0.5);
  state = mergeProgress("downloading", {fraction: 0.5}, "downloading", null);
  assert.deepEqual(state, {phase: "downloading", progress: {fraction: 0.5}});
  // A phase never goes back (a late "queued" after downloading stays downloading).
  state = mergeProgress("downloading", {fraction: 0.5}, "queued", null);
  assert.equal(state.phase, "downloading");
});

test("redd.it: only redd.it short links and v.redd.it videos; image hosts get no button (1.0.1)", () => {
  assert.equal(page("https://redd.it/abc123")?.platform, "reddit");
  assert.equal(page("https://v.redd.it/abc123")?.platform, "reddit");
  assert.equal(page("https://i.redd.it/abc123.jpg"), null);
  assert.equal(page("https://preview.redd.it/abc123.jpg?width=640"), null);
  assert.equal(page("https://redd.it/"), null);
});

test("polling is every 2 s (NoAdsDL allows 100 requests a minute per IP, polls included)", () => {
  assert.match(read(), /const POLL_INTERVAL_MS = 2000;/);
});

test("2.2 feeds: the button may appear only on feed pages of feed-style platforms", () => {
  const feeds = [
    ["https://www.tiktok.com/foryou", "tiktok"], ["https://www.tiktok.com/", "tiktok"], ["https://www.tiktok.com/following", "tiktok"],
    ["https://x.com/home", "twitter"], ["https://x.com/NASA", "twitter"], ["https://www.reddit.com/r/videos/", "reddit"],
    ["https://www.instagram.com/", "instagram"], ["https://www.facebook.com/", "facebook"], ["https://soundcloud.com/discover", "soundcloud"],
  ];
  for (const [href, platform] of feeds) {
    const feed = feedPageFor(href);
    assert.equal(feed?.platform, platform, href);
    assert.equal(feed.workflow, "feed", href);
    assert.equal(feed.feed, true, href);
  }
  assert.deepEqual(feedPageFor("https://soundcloud.com/discover").outputs, ["mp3"]);
  assert.equal(new URL(feedPageFor("https://x.com/home").route, "https://noadsdl.com").pathname, "/twitter-video-downloader");
  // A single media page keeps the URL-based flow; YouTube and grid-style sites
  // (opening a video there changes the URL) never use feed detection; sites
  // that are not matched have no feed button either.
  for (const href of [
    "https://www.tiktok.com/@user/video/123456789", "https://x.com/u/status/1", "https://www.youtube.com/", "https://www.youtube.com/feed/subscriptions",
    "https://odysee.com/", "https://ok.ru/video", "https://bsky.app/", "https://9gag.com/hot", "https://vimeo.com/", "https://nottiktok.com/foryou", "https://example.com/",
  ]) assert.equal(feedPageFor(href), null, href);
});

test("button position: defaults clear mobile bottom bars and bad stored values are ignored; keys are prefixed noadsdl.", () => {
  assert.deepEqual(readDock("compact"), {side: "right", bottom: 96});
  assert.deepEqual(readDock("wide"), {side: "right", bottom: 16});
  const asked = [];
  try {
    globalThis.GM_getValue = (key) => { asked.push(key); return {compact: {side: "left", bottom: 240.6}, wide: {side: "top", bottom: 5}}; };
    assert.deepEqual(readDock("compact"), {side: "left", bottom: 241});
    assert.deepEqual(readDock("wide"), {side: "right", bottom: 16});
    assert.deepEqual([...new Set(asked)], ["noadsdl.dock"]);
  } finally {
    delete globalThis.GM_getValue;
  }
});

test("every stored value uses the noadsdl. prefix, so it never collides with another downloader userscript", () => {
  const source = read();
  assert.match(source, /const STORAGE_PREFIX = "noadsdl\.";/);
  // GM_getValue / GM_setValue are only called through readValue / writeValue (which add the prefix).
  const direct = [...source.matchAll(/GM_(?:get|set)Value\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(direct.every((args) => args.startsWith("STORAGE_PREFIX + ")), direct.join(" | "));
  assert.doesNotMatch(source, /readValue\("(?!noadsdl)[^"]*"[^)]*\)[^;]*GM_/);
  // The element ids are distinct from NoBsDL's "nobsdl-download-widget" / "nobsdl-video-button".
  assert.match(source, /const WIDGET_ID = "noadsdl-download-widget";/);
  assert.match(source, /const INLINE_ID = "noadsdl-video-button";/);
});

test("rating note: off while LISTING_URL is empty, else after the 3rd saved file, once more after the 15th after \"Not now\", only locally", () => {
  const source = read();
  // 1.0.0 ships without a Greasy Fork listing id: the note must stay off until it is filled in.
  assert.match(source, /const LISTING_URL = "https:\/\/greasyfork\.org\/scripts\/610011";/);
  assert.equal(mod.LISTING_URL, "https://greasyfork.org/scripts/610011");
  assert.match(source, /if \(LISTING_URL && \(\(rateState === "new" && saved >= 3\) \|\| \(rateState === "later" && saved >= 15\)\)\) \{/);
  assert.match(source, /writeValue\("savedCount", saved\)/);
  assert.match(source, /const rateState = readValue\("rateState", "new"\);/);
  assert.match(source, /externalLink\(LISTING_URL \+ "\/feedback", t\("Rate it ★"\)\)/);
  assert.match(source, /rate\.addEventListener\("click", \(\) => answer\("done"\)\)/);
  assert.match(source, /onclick: \(\) => answer\(rateState === "new" \? "later" : "done"\)/);
  // No reward is offered and nothing about it is sent anywhere.
  assert.doesNotMatch(source, /rate[^\n]{0,80}(?:unlock|reward|bonus|free download)/i);
});

test("buttons on videos open the bare video, never a playlist or tracking link", () => {
  const {singleVideoUrl} = mod;
  assert.equal(singleVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijkl&index=3&pp=ygU"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(singleVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(singleVideoUrl("https://www.youtube.com/shorts/abcdEFGH123"), "https://www.youtube.com/shorts/abcdEFGH123");
  assert.equal(singleVideoUrl("https://www.youtube.com/playlist?list=PLabcdefghijkl"), null);
  assert.equal(singleVideoUrl("https://www.tiktok.com/@someone/video/7300000000000000000"), "https://www.tiktok.com/@someone/video/7300000000000000000");
  assert.equal(singleVideoUrl("https://www.youtube.com/"), null);
});

test("panel language: complete translations, same placeholders, English fallback, no leftover keys", () => {
  const {UI_KEYS, UI_TEXT, t, setLocale, pickLocale} = mod;
  const source = read();
  // Every literal passed to t() in the code has a translation slot.
  const used = new Set([...source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]));
  for (const key of ["Queue", "Download", "Process", "Ready"]) used.add(key);   // the step labels go through t(label)
  for (const key of used) assert.ok(UI_KEYS.includes(key), "missing key: " + key);
  // ... and every key is still used (no translation for text that no longer exists).
  for (const key of UI_KEYS) assert.ok(used.has(key), "unused key: " + key);
  assert.equal(new Set(UI_KEYS).size, UI_KEYS.length, "duplicate keys");
  assert.ok(!UI_KEYS.some((k) => /NoBsDL|Android & Windows|Save again/.test(k)));
  const holes = (text) => [...text.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join();
  for (const [locale, list] of Object.entries(UI_TEXT)) {
    assert.equal(list.length, UI_KEYS.length, locale);
    list.forEach((text, i) => {
      assert.ok(typeof text === "string" && text.trim(), locale + " #" + i);
      assert.doesNotMatch(text, /NoBsDL/, locale);
      assert.equal(holes(text), holes(UI_KEYS[i]), locale + ": " + UI_KEYS[i]);
      // A note that runs into a link keeps its trailing space (CJK needs none).
      if (UI_KEYS[i].endsWith(" ") && !/^(?:zh|ja)/.test(locale)) assert.ok(text.endsWith(" "), locale + ": " + UI_KEYS[i]);
      // The brand stays in every string that names it.
      if (UI_KEYS[i].includes("NoAdsDL")) assert.ok(text.includes("NoAdsDL"), locale + ": " + UI_KEYS[i]);
    });
  }
  assert.deepEqual(Object.keys(UI_TEXT).sort(), ["de", "es", "fr", "id", "it", "ja", "ko", "pl", "pt", "ru", "tr", "uk", "vi", "zh-CN", "zh-TW"]);
  assert.equal(pickLocale(["zh-TW", "en"]), "zh-TW");
  assert.equal(pickLocale(["zh-Hant-HK"]), "zh-TW");
  assert.equal(pickLocale(["zh"]), "zh-CN");
  assert.equal(pickLocale(["pt-BR"]), "pt");
  assert.equal(pickLocale(["ro-RO", "de-DE"]), "de");
  assert.equal(pickLocale(["en-GB", "fr"]), "en");
  assert.equal(pickLocale(["ro"]), "en");
  setLocale("ru");
  assert.equal(t("Connecting to {0}", "YouTube"), "Подключение к YouTube");
  assert.equal(t("{0} of {1}", "50.0 MB", "200 MB"), "50.0 MB из 200 MB");
  assert.equal(t("not a key"), "not a key");
  setLocale("xx");
  assert.equal(t("Download"), "Download");
  setLocale("en");
});

test("the userscript-manager menu entry names NoAdsDL, so it differs from other downloader scripts' entries", () => {
  const {t, setLocale, UI_TEXT} = mod;
  assert.equal(t("NoAdsDL: turn the buttons on videos on/off"), "NoAdsDL: turn the buttons on videos on/off");
  for (const locale of Object.keys(UI_TEXT)) {
    setLocale(locale);
    assert.ok(t("NoAdsDL: turn the buttons on videos on/off").startsWith("NoAdsDL: "), locale);
  }
  setLocale("en");
});

test("no Android & Windows app link and no \"Save again\" link: NoAdsDL has no apps and its files are one-shot", () => {
  const source = read();
  assert.doesNotMatch(source, /Android & Windows|isIosDevice|\/apps/);
  assert.doesNotMatch(source, /Save again/);
  assert.equal(typeof mod.isIosDevice, "undefined");
});

test("Supporter job progress: conversion percent is shown, bytes without a percent show a working bar", () => {
  const mod = require(SCRIPT.pathname);
  const {normalizeStatus, progressView} = mod;
  const conv = normalizeStatus({status: "downloading", phase: "Converting 3:30 of audio to MP3…", progress_percent: 64});
  assert.equal(conv.phase, "converting");
  const cv = progressView(conv.phase, conv.progress, 4, "YouTube", "mp3");
  assert.equal(cv.mode, "measured");
  assert.match(cv.text, /64%/);
  const early = normalizeStatus({status: "downloading", phase: "Downloading", progress_percent: 0, downloaded_mb: 1, total_mb: 200});
  const ev = progressView(early.phase, early.progress, 2, "YouTube", "mp4");
  assert.equal(ev.mode, "working");
  assert.match(ev.text, /of/);
});
