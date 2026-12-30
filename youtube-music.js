// Controls the YouTube Music app of Google Chrome through macOS's own media controls.
// Based on https://github.com/linuseing/sift-spotify, see LICENSE.
ObjC.import("AppKit")

const mediaControl = "/opt/homebrew/bin/media-control"
const installCommand = "brew install media-control"
const origin = "https://music.youtube.com"
const onlySongs = "EgWKAQIIAWoKEAkQBRAKEAMQBA=="
const appIdentifier = "com.google.Chrome.app.cinhimbnkkaeohfgghhklpknlkffjgod"
const automationIsDenied = -1743
const changeChecks = 30
const secondsBetweenChecks = 0.1
const secondsToRewind = 0.3
const secondsToJump = 10
const volumeStep = 10
const coverChecks = 4
const raiseChecks = 50
const appStartChecks = 50
const maximumSongs = 12
// As many as fit below the current one.
const maximumArtistSongs = 5

const commands = {
  now: showWidget,
  player: showPlayer,
  toggle: () => change(() => runMediaControl("toggle-play-pause"), (before, now) => now.playing !== before.playing),
  next: () => change(() => runMediaControl("next-track"), hasNewTrack),
  previous: () => change(playPrevious, hasNewTrack),
  forward: () => jump((position) => position + secondsToJump),
  back: () => jump((position) => position - secondsToJump),
  restart: () => jump(() => 0),
  louder: () => changeVolume(volumeStep),
  quieter: () => changeVolume(-volumeStep),
  show: showApp,
  find: findSongs,
  play: playSong,
}

// Sift adds the arguments of an action to those of the command it belongs to.
function run([command, action = command, ...options]) {
  try {
    return JSON.stringify(commands[action](...options))
  } catch (error) {
    return JSON.stringify(explain(error, action === command))
  }
}

// MARK: Media controls

const isInstalled = () => $.NSFileManager.defaultManager.isExecutableFileAtPath(mediaControl)

function runProgram(path, options) {
  const task = $.NSTask.alloc.init
  const pipe = $.NSPipe.pipe
  task.executableURL = $.NSURL.fileURLWithPath(path)
  task.arguments = options
  task.standardOutput = pipe
  if (!task.launchAndReturnError($())) return null

  const answer = pipe.fileHandleForReading.readDataToEndOfFile
  task.waitUntilExit
  return task.terminationStatus === 0 ? $.NSString.alloc.initWithDataEncoding(answer, $.NSUTF8StringEncoding).js : null
}

function runMediaControl(...options) {
  const answer = runProgram(mediaControl, options)
  if (answer === null) throw new Error(`media-control ${options[0]} failed`)
  return answer
}

const readTrack = () => JSON.parse(runMediaControl("get", "--now", `--bundle-id=${appIdentifier}`))[0]

// macOS often knows the song a moment before its cover.
function readTrackWithCover() {
  let track = readTrack()
  for (let check = 1; check < coverChecks && track && !track.artworkData; check++) {
    delay(secondsBetweenChecks)
    track = readTrack()
  }
  return track
}

const readLastPlayed = () => JSON.parse(runMediaControl("get", "--now", "--no-artwork"))

const isInControl = (lastPlayed) => lastPlayed?.bundleIdentifier === appIdentifier

// Answers with nothing, so that Sift loads the player again.
function change(action, isDone) {
  // macOS sends controls to whichever app played last, so never to another one.
  const before = readLastPlayed()
  if (!isInControl(before)) {
    return { message: { text: "Another app played last. Press play in YouTube Music first", style: "failure" } }
  }

  action(before)

  for (let check = 0; check < changeChecks; check++) {
    // macOS reports nothing for a moment while the next song loads.
    const now = readTrack()
    if (now && isDone(before, now)) break
    delay(secondsBetweenChecks)
  }

  return {}
}

function playPrevious() {
  // Later than a few seconds into a track, YouTube Music would only start it again.
  runMediaControl("seek", "0")
  delay(secondsToRewind)
  runMediaControl("previous-track")
}

const hasNewTrack = (before, now) => now.playing && (now.title !== before.title || now.artist !== before.artist)

function jump(findPosition) {
  const target = ({ elapsedTimeNow, duration }) => Math.min(Math.max(0, findPosition(elapsedTimeNow)), duration - 1)
  return change(
    (before) => runMediaControl("seek", String(target(before))),
    (before, now) => Math.abs(now.elapsedTimeNow - target(before)) < 3,
  )
}

function changeVolume(offset) {
  const system = systemAdditions()
  const volume = readVolume(system)
  if (volume === null) return { message: { text: "This output has no volume control", style: "failure" } }

  system.setVolume(null, { outputVolume: Math.min(100, Math.max(0, volume + offset)) })
  return {}
}

function systemAdditions() {
  const system = Application.currentApplication()
  system.includeStandardAdditions = true
  return system
}

function readVolume(system) {
  const { outputVolume } = system.getVolumeSettings()
  return typeof outputVolume === "number" ? outputVolume : null
}

function showApp() {
  const workspace = $.NSWorkspace.sharedWorkspace
  const app = workspace.URLForApplicationWithBundleIdentifier(appIdentifier)
  if (!app.isNil() && workspace.openURL(app)) return {}
  return { message: { text: "The YouTube Music app of Chrome isn’t installed", style: "failure" } }
}

// MARK: Player

function showPlayer() {
  if (!isInstalled()) return { view: installList() }
  const track = readTrackWithCover()
  return { view: track ? playerList(track) : closedList() }
}

function playerList(track) {
  const controls = playerControls(track.playing)
  const artistSongs = readArtistSongs(track.artist)
  return {
    type: "list",
    title: "YouTube Music",
    placeholder: "Search songs and artists",
    search: ["find"],
    refresh: artistSongs ? secondsToRefresh(track) : 1,
    sections: [
      { items: [nowPlaying(track, controls)] },
      artistSection(track.artist, (artistSongs ?? []).filter(({ title }) => title !== track.title), controls),
    ],
  }
}

const artistSection = (artist, songs, controls) => ({
  title: `More from ${artist}`,
  items: songs.slice(0, maximumArtistSongs).map((song) => songItem(song, controls)),
})

// Only those with an icon are buttons.
function playerControls(isPlaying) {
  return [
    { title: "Previous", icon: "backward.fill", shortcut: "left", run: ["previous"] },
    { title: isPlaying ? "Pause" : "Play", icon: isPlaying ? "pause.fill" : "play.fill", shortcut: "space", run: ["toggle"], default: true },
    { title: "Next", icon: "forward.fill", shortcut: "right", run: ["next"] },
    { title: `Forward ${secondsToJump} Seconds`, shortcut: "cmd+shift+n", run: ["forward"] },
    { title: `Back ${secondsToJump} Seconds`, shortcut: "cmd+shift+p", run: ["back"] },
    { title: "Start Over", shortcut: "cmd+shift+s", run: ["restart"] },
    { title: "Louder", shortcut: "cmd+u", run: ["louder"] },
    { title: "Quieter", shortcut: "cmd+d", run: ["quieter"] },
    { title: "Show YouTube Music", shortcut: "cmd+o", run: ["show"] },
  ]
}

// Nothing for a new artist at first, so that the player opens without waiting for the search.
function readArtistSongs(artist) {
  const file = dataFile("artist.json")
  if (!file || !artist) return []

  const known = readSavedArtist(file)
  if (known.artist !== artist) {
    saveArtistSongs(file, { artist })
    return null
  }
  if (known.songs) return known.songs

  // Saved before the search, so that a failed one isn't repeated with every refresh.
  saveArtistSongs(file, { artist, songs: [] })
  // The search also finds similar artists.
  const names = artist.split(/, | & /)
  const songs = searchSongs(artist).filter(({ credits }) => names.some((name) => credits.includes(name)))
  downloadCovers(songs, "artist")
  saveArtistSongs(file, { artist, songs })
  return songs
}

function readSavedArtist(file) {
  const saved = $.NSString.stringWithContentsOfFileEncodingError(file, $.NSUTF8StringEncoding, $())
  return saved.isNil() ? {} : JSON.parse(saved.js)
}

function saveArtistSongs(file, content) {
  $(JSON.stringify(content)).writeToFileAtomicallyEncodingError(file, true, $.NSUTF8StringEncoding, $())
}

function nowPlaying(track, controls) {
  return {
    id: "now",
    image: cover(track),
    lines: [
      { left: [{ text: track.title }], right: track.playing ? [] : [{ tag: "Paused", color: "secondary" }] },
      { left: [{ text: credits(track), color: "secondary" }] },
      ...progress(track),
    ],
    keywords: ["play", "pause"],
    actions: controls,
  }
}

// Sooner if the track ends before that.
const secondsToRefresh = ({ playing, duration, elapsedTimeNow }) =>
  playing && duration > 0 ? Math.min(5, Math.max(1, duration - elapsedTimeNow + 0.5)) : 5

function closedList() {
  const file = dataFile("artist.json")
  const { artist, songs = [] } = file ? readSavedArtist(file) : {}
  return {
    type: "list",
    title: "YouTube Music",
    placeholder: "Search songs and artists",
    search: ["find"],
    refresh: 2,
    sections: [
      {
        items: [{
          id: "show",
          image: "logo.png",
          lines: [
            { left: [{ text: "Nothing is playing" }] },
            { left: [{ text: "Type to find a song, or open YouTube Music", color: "secondary" }] },
          ],
          actions: [{ title: "Open YouTube Music", run: ["show"] }],
        }],
      },
      artistSection(artist, songs),
    ],
  }
}

function installList() {
  return {
    type: "list",
    title: "YouTube Music",
    sections: [{
      items: [{
        id: "install",
        lines: [{ left: [{ icon: "terminal" }, { text: "Install media-control first" }], right: [{ text: installCommand, color: "secondary" }] }],
        actions: [{ title: "Copy Command", copy: { text: installCommand } }],
      }],
    }],
  }
}

// MARK: Widget

function showWidget() {
  const track = isInstalled() && readTrackWithCover()
  // Nothing to show, so Sift leaves the widget out.
  if (!track) return {}

  return {
    widget: {
      image: cover(track),
      lines: [
        { left: [{ text: track.title }] },
        { left: [{ text: credits(track), color: "secondary" }] },
        ...progress(track),
      ],
      actions: [
        { title: "Previous", icon: "backward.fill", run: ["previous"] },
        { title: track.playing ? "Pause" : "Play", icon: track.playing ? "pause.fill" : "play.fill", run: ["toggle"], default: true },
        { title: "Next", icon: "forward.fill", run: ["next"] },
        { title: "Show YouTube Music", shortcut: "cmd+o", run: ["show"] },
      ],
      refresh: secondsToRefresh(track),
    },
  }
}

const credits = ({ artist, album }) => [artist, album].filter(Boolean).join(" · ")

function progress({ playing, elapsedTimeNow, duration }) {
  if (!(duration > 0)) return []
  const value = Math.min(duration, elapsedTimeNow ?? 0)
  return [{ left: [{ progress: { value, total: duration, clock: playing ? "running" : "paused" }, color: playing ? "red" : "secondary" }] }]
}

// MARK: Search

function findSongs() {
  const { query } = input().values
  const songs = searchSongs(query)
  downloadCovers(songs, "search")
  return {
    view: {
      type: "list",
      sections: [{ title: `Songs for “${query}”`, items: songs.map((song) => songItem(song)) }],
    },
  }
}

function songItem(song, controls = []) {
  return {
    id: song.id,
    image: song.coverFile ?? "no-cover",
    lines: [
      { left: [{ text: song.title }], right: [{ text: song.length, color: "secondary" }] },
      { left: [{ text: song.credits, color: "secondary" }] },
    ],
    actions: [
      { title: "Play Song", run: ["play", song.id] },
      { title: "Copy Link", shortcut: "cmd+shift+c", copy: { text: songURL(song.id) } },
      ...controls.map(({ title, shortcut, run }) => ({ title, shortcut, run })),
    ],
  }
}

const songURL = (id) => `${origin}/watch?v=${id}`

// The search of the website itself, without a login. It isn't an official interface.
function searchSongs(query) {
  const request = {
    context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20261201.01.00", hl: "en" } },
    query,
    params: onlySongs,
  }
  const answer = runProgram("/usr/bin/curl", [
    "-q", "-fsS", "--proto", "=https", "--max-time", "10",
    "-H", "Content-Type: application/json", "-H", `Origin: ${origin}`,
    "--data-raw", JSON.stringify(request), `${origin}/youtubei/v1/search?prettyPrint=false`,
  ])
  if (answer === null) throw new Error("YouTube Music couldn’t be searched")

  return findAll(JSON.parse(answer), "musicResponsiveListItemRenderer").map(readSong).filter(Boolean).slice(0, maximumSongs)
}

function readSong(row) {
  const id = findAll(row, "videoId")[0]
  const [title, details] = row.flexColumns.map((column) => findAll(column, "runs").flat().map((part) => part.text).join(""))
  if (!isSongID(id) || !title || !details) return null

  const credits = details.split(" • ")
  const length = /^[\d:]+$/.test(credits.at(-1)) ? credits.pop() : ""
  return { id, title, length, credits: credits.join(" · "), coverURL: findAll(row, "thumbnails")[0]?.at(-1)?.url }
}

function findAll(value, key) {
  if (value === null || typeof value !== "object") return []
  return Object.entries(value).flatMap(([name, child]) => name === key ? [child] : findAll(child, key))
}

const isSongID = (id) => /^[\w-]{11}$/.test(id)

function downloadCovers(songs, folderName) {
  const folder = emptyFolder(folderName)
  // The addresses come from outside, so only YouTube's picture servers and characters curl takes literally.
  const covered = songs.filter(({ coverURL }) => /^https:\/\/((lh3|yt3)\.googleusercontent\.com|i\.ytimg\.com)\/[\w\-.~/=?&%]+$/.test(coverURL))
  if (!folder || !covered.length) return

  runProgram("/usr/bin/curl", [
    "-q", "-fs", "--proto", "=https", "--max-time", "3", "--parallel", "--remove-on-error",
    ...covered.flatMap(({ id, coverURL }) => ["-o", `${folder}/${id}`, coverURL]),
  ])
  for (const song of covered) song.coverFile = `${folder}/${song.id}`
}

function input() {
  const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
  return JSON.parse($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js)
}

// Loads the song in the app's window, for which macOS asks once whether Chrome may be controlled.
function playSong(id) {
  if (!isSongID(id)) throw new Error("That isn’t a song")

  const before = readTrack()
  const appInFront = frontmostApp()
  const tab = findMusicTab() ?? startInBackground()
  // Chrome asks whether to leave the page while a song is playing.
  if (before?.playing && isInControl(readLastPlayed())) runMediaControl("pause")
  tab.url = songURL(id)
  bringBack(appInFront)

  for (let check = 0; check < changeChecks; check++) {
    const now = readTrack()
    const isStarted = now?.playing && (!before || hasNewTrack(before, now) || now.elapsedTimeNow < before.elapsedTimeNow)
    if (isStarted) return { message: { text: `Playing ${now.title}`, style: "success" } }
    delay(secondsBetweenChecks)
  }

  return { message: { text: "The song is loaded, but hasn’t started yet. Clear the search and press Space", style: "failure" } }
}

function frontmostApp() {
  // Without it, macOS doesn't tell a script about changes.
  $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.02))
  return $.NSWorkspace.sharedWorkspace.frontmostApplication
}

// Chrome raises the window of an app when a script loads a page in it.
function bringBack(app) {
  const isMusic = ({ bundleIdentifier }) => bundleIdentifier.js === appIdentifier
  if (app.isNil() || isMusic(app)) return

  for (let check = 0; check < raiseChecks; check++) {
    if (isMusic(frontmostApp())) {
      app.activateWithOptions(0)
      return
    }
  }
}

function startInBackground() {
  if (runProgram("/usr/bin/open", ["-g", "-b", appIdentifier]) === null) throw new Error("The YouTube Music app of Chrome isn’t installed")

  for (let check = 0; check < appStartChecks; check++) {
    delay(secondsBetweenChecks)
    const tab = findMusicTab()
    if (tab) return tab
  }
  throw new Error("YouTube Music didn’t start")
}

function findMusicTab() {
  const chrome = Application("com.google.Chrome")
  if (!chrome.running()) return null

  const windows = chrome.windows()
    .map((window) => ({ tabCount: window.tabs.length, tab: window.tabs.whose({ url: { _beginsWith: `${origin}/` } })()[0] }))
    .filter(({ tab }) => tab)
  // The app's window never has a second tab.
  return (windows.find(({ tabCount }) => tabCount === 1) ?? windows[0])?.tab
}

// MARK: Cover

// Sift only shows pictures that are files. Keeps the one of the current track.
function cover({ artworkData }) {
  // The end of a picture differs between covers, unlike its start.
  const name = artworkData && `${artworkData.length}-${artworkData.slice(-60).replace(/\W/g, "_")}`
  const file = name && dataFile(`covers/${name}`)
  // A picture that doesn't exist, so that Sift shows a symbol.
  if (!file) return "no-cover"
  if ($.NSFileManager.defaultManager.fileExistsAtPath(file)) return file

  emptyFolder("covers")
  const picture = $.NSData.alloc.initWithBase64EncodedStringOptions(artworkData, $.NSDataBase64DecodingIgnoreUnknownCharacters)
  return picture.writeToFileAtomically(file, true) ? file : "no-cover"
}

function dataFile(name) {
  const folder = $.NSProcessInfo.processInfo.environment.objectForKey("SIFT_DATA")
  return folder.isNil() ? null : `${folder.js}/${name}`
}

function emptyFolder(name) {
  const folder = dataFile(name)
  if (!folder) return null

  const files = $.NSFileManager.defaultManager
  files.removeItemAtPathError(folder, $())
  files.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(folder, true, $(), $())
  return folder
}

// MARK: Problems

// Without a page, Sift shows the message on the one that is open.
function explain(error, isPage) {
  const text = error.errorNumber === automationIsDenied
    ? "To play songs from the search, allow Google Chrome in System Settings → Privacy & Security → Automation"
    : String(error.message || error)
  return {
    view: isPage ? { type: "list", title: "YouTube Music", emptyText: text, sections: [] } : undefined,
    message: { text, style: "failure" },
  }
}
