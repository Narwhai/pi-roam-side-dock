# Side dock

Tabs at the right of a thread in Pi Roam's Coding app, such as JJ and Terminals. The dock stays while you switch threads and follows each one's folder.

- **Tabs.** Click a tab, or use the left and right arrow keys on the bar. Each gets the full height. Switching tabs keeps a terminal attached, with its scrollback. The Terminals tab never starts a shell by itself.
- **⋯** chooses the tabs: any panel a thread's **+** offers, from Pi Roam or another plugin. It starts with [JJ](https://github.com/Narwhai/pi-roam-jj), where that is installed, and Terminals.
- **Drag the left edge** to resize the dock. **⌘⌥B** (Ctrl+Alt+B) folds it to a strip of icons; click one to open its tab.
- The width, tabs and selection are saved on this device.
- Phones use Pi Roam's own views instead.

It works with Pi Roam's own sidebar and with one that replaces it, as long as that draws the sections other plugins add (`CodingRailSections`).

## Install

```sh
pi-roam plugin install git:github.com/Narwhai/pi-roam-side-dock
```

## How it works

The dock's frame is a section of the Coding app's sidebar that draws beside the app instead (`DockShell`): the app never unmounts its sidebar, so the frame stays between threads. Each thread's view fills it (`DockFill`), so a panel works in the thread's folder and opens files in the thread's tabs. `web-plugin.ts` has what is saved.

## Develop

`npm install --ignore-scripts`, then link the running Pi's packages:

```sh
mkdir -p node_modules/@earendil-works
for each in pi-roam elanor-react elanor-markdown; do
	ln -sfn ~/.local/share/pi/install/current/node_modules/@earendil-works/$each node_modules/@earendil-works/$each
done
ln -sfn ~/.local/share/pi/install/current/node_modules/react node_modules/react
```

Needs Node 26 (Pi's own works: `PATH=~/.local/share/pi/install/current/node/bin:$PATH`).

```sh
npm run format && npm run check
CHROMIUM_BIN=… npm run test:browser   # pictures in /tmp/pi-roam-shots
```

The tests that need the JJ and Threads plugins look for `../pi-roam-jj` and `../pi-roam-threads`, and are skipped without them.
