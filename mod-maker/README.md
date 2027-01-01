# Everywhere Else mod maker

Make mods for [Everywhere Else](https://blakelyn.itch.io/everywhere-else), a free, unofficial fan game, by saying what you want. Plug this into Claude or Codex and write:

> Make me a taco truck with a giant taco on the roof.

It builds the car, looks at pictures of it, fixes what's wrong and puts it into your game. It can also change the game's pictures and sounds, put your songs on the car radio and tune parts:

> Make all the trees pink.
> Put a party hat on the coupe.
> Give me a horn that quacks.

## What you need

- The game, installed with its [launcher](https://blakelyn.itch.io/everywhere-else), on Windows, Mac or Linux.
- The Claude app on your computer, Claude Code, or Codex.
- For Claude Code and Codex also [Node.js](https://nodejs.org), version 20 or newer. The Claude app brings its own.

## Set it up

**Claude app.** Download [everywhere-else-mod-maker.mcpb](https://github.com/BlakePixHil/everywhere-else/raw/main/mod-maker/everywhere-else-mod-maker.mcpb) and double-click it. If nothing opens, go to Settings, Extensions, Advanced settings, Install Extension in the Claude app, and choose the file there. Press Install.

**Claude Code.** Type these two lines into it, one after the other:

```
/plugin marketplace add BlakePixHil/everywhere-else
/plugin install mod-maker@everywhere-else
```

**Codex.** Type these two lines into a terminal, then start Codex again:

```
codex plugin marketplace add BlakePixHil/everywhere-else
codex plugin add mod-maker@everywhere-else
```

Anything else that speaks MCP can run it with `node server.js`.

## Good to know

- Start the game again to see what changed. A new car is in Q's Factory, under Change parts, Body.
- Say what you don't like, as you would to a friend: "the hat is too small", "make it more rusty".
- Your AI can't hear. Listen to sounds yourself, and tell it what to change.
- It can't make songs, race tracks or new places.
- Is something wrong? Ask your AI to check the mod. It starts the game without a window and reads what it says.

## Sharing

Open the launcher, go to Mods, then Share yours, and press Share beside your mod. A person looks at every mod before others can get it. Please share only what you made yourself, or what its maker lets you share, and nothing from the original PlayStation 2 game.

## Is it safe?

It runs on your own computer and uploads nothing by itself. What you say, and the pictures it makes, go to the AI that you use, as in any chat. It writes only into mods that you made there, and into a folder of its own ("Everywhere Else Mod Maker", beside the game's saves). Mods are pictures, models, sounds and numbers, never programs. Your saved games are left alone.

## To take it out

In the Claude app under Settings, Extensions. In Claude Code: `/plugin uninstall mod-maker@everywhere-else`. In Codex: `codex plugin remove mod-maker@everywhere-else`. Your mods stay.

## For programmers

`server.js` is built from `source/`: `npm install`, `npm run build`, `npm test`. To use a copy of the game that isn't from the launcher, set `EVERYWHERE_ELSE_GAME` to the path of its program.

Questions? Come to [our Discord server](https://discord.gg/a2hvjtYKxf).
