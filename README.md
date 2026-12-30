# YouTube Music for Sift

See what is playing in the YouTube Music app of Google Chrome, control it, and search for songs, all in [Sift](https://github.com/vincenzoauricchio/sift).

- Type to search YouTube Music. <kbd>↩</kbd> plays the song and replaces the current queue.
- <kbd>←</kbd> previous, <kbd>→</kbd> next, and <kbd>Space</kbd> to play or pause, while the search field is empty.
- <kbd>⌘</kbd> <kbd>K</kbd> shows everything else, such as skipping 10 seconds and the volume of the Mac.
- The widget shows the current song above your favorites.

## Install

You need a Mac with Apple silicon, Sift 0.8.0 or later, and YouTube Music [installed as an app](https://support.google.com/chrome/answer/9658361) in Google Chrome.

1. Run `brew install media-control`.
2. In the plugin settings of Sift, turn on **Allow plugins** and add `https://github.com/RealSocius/sift-youtube-music`.
3. Turn on the **YouTube Music** widget there to see the current song whenever Sift opens.

When you play a song from the search for the first time, macOS asks whether Google Chrome may be controlled.

## Good to know

- The search uses the one of the YouTube Music website, without a login. It isn't an official interface, so it can stop working at any time.
- [media-control](https://github.com/ungive/media-control) reads and controls what is playing through a private part of macOS, which an update can break.
- Songs from the search only play in the app. A normal browser tab doesn't show up in the player.
- This project has nothing to do with YouTube or Google. The logo belongs to them.

## License

[MIT](LICENSE). Based on [Spotify for Sift](https://github.com/linuseing/sift-spotify) by linuseing.
