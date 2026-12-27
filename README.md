# Threads

A [Pi Roam](https://pi.dev/roam) plugin that groups the sidebar's sessions by what they need from you: an inbox for your
agents. It is modeled after [T3 Code](https://t3.codes)'s sidebar. The Threads tab at the top shows the groups, the
Projects tab the project tree.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/dbachelder/pi-roam-threads/main/screenshots/sidebar-light.png">
  <img alt="The sidebar: the Inbox at the top, Snoozed, Settled and Archived at the bottom" src="https://raw.githubusercontent.com/dbachelder/pi-roam-threads/main/screenshots/sidebar-dark.png" width="304">
</picture>

## Install

```sh
pi-roam plugin install npm:@dbachelder/pi-roam-threads
```

Or from git: `pi-roam plugin install git:github.com/dbachelder/pi-roam-threads`.

Built against Pi Roam 1.11.0; it needs 1.10.0 or a newer 1.x.

Pull request titles and states need the [GitHub CLI](https://cli.github.com), signed in on the machines your sessions
work on.

## The Threads tab

| Group | What is in it |
| --- | --- |
| Pinned | Sessions you pinned; the same pins as the project tree's. Shown while there are any. |
| Inbox | Everything waiting for you: finished, failed, or asking you something. It has no header and is always open. |
| Working | Sessions with a run going, from the moment you send a message, or whose agent [waits for something](#with-automation). |
| Snoozed | Sessions put away until a time, or until you wake them. |
| Settled | Sessions you are done with. |
| Archived | Archived sessions, with Restore. |

Pinned and the Inbox are at the top of the sidebar, the other groups at its bottom. Each group but the Inbox folds.

A header's number counts the sessions read so far. With a plus (`50+`) there are more: **More**, below the open group's
rows, reads the next ones.

A row shows the session's name and status, then its machine, project and pull requests. Under a pointer it offers
Snooze and Settle, or the way back from either. Everything else is in its right-click menu; without a pointer, under ⋯.

A machine whose name starts with an emoji (`🚀 workstation`) shows that emoji instead of the laptop or server icon. A
project's (`🛍️ web-shop`) takes the place of its two letters. A symbol or Chinese character with a space after it
(`★ web-shop`, `木 web-shop`) works too.

<img alt="The snooze times, opened from a session's row" src="https://raw.githubusercontent.com/dbachelder/pi-roam-threads/main/screenshots/snooze.png" width="740">

A snooze lasts 30 minutes, an hour, until tomorrow or next Monday at 9:00, or until you wake it. **In** drills down to
1–24 hours or 1–14 days, **Another day** to an hour on one of the next 14 days, and **Custom…** takes any date and time.

- A snoozed session comes back early if it fails or asks you something. A finished answer doesn't wake it.
- With the Automation plugin, it also comes back once [its agent's wait is over](#with-automation).
- A settled session comes back when it gets a new message. Settling also unpins.
- Settle isn't offered while a session works.
- The groups are your own: other people in a shared workspace don't see them. They follow you across devices.

## Ask the agent

Tell a session's agent "snooze this until Friday at 2", "we're done here" or "pin this", and it files its own session in
your sidebar. It has one tool for that, `organize`, modeled after T3 Code's `t3_thread_organize`: snooze, settle, pin,
and the way back from each.

- It is told to do so only when you ask. Waiting for something doesn't snooze a session.
- Only the sidebar of the person whose message it is answering changes, and only for that session.
- Settling happens once the agent has answered. If its run fails or you stop it, nothing is settled.
- The move is made by your open Pi Roam page. With none open, it happens when you next open one.

To take the tool away, switch it off under **Threads** in the settings of Pi, a project or a session.

## With Automation

Optional: [Automation](https://github.com/dbachelder/pi-roam-automation) (0.4.0 or newer, on Pi Roam 1.11.0 or newer)
gives agents schedules, and waits that a script ends. There is nothing to set up, and neither plugin needs the other.

```sh
pi-roam plugin install npm:@dbachelder/pi-roam-automation
```

With Automation 0.5.0 or newer, the Pi's owners get an **Automations** tab between Threads and Projects to search,
filter, sort, make, edit and switch off schedules and waits.

<img alt="The Automations tab: a search field, a filter and a sort above five automations, each with a switch and a second line saying when it runs and in which session" src="https://raw.githubusercontent.com/dbachelder/pi-roam-automation/main/docs/7-tab.png" width="384">

With Automation 0.6.0 or newer, a session whose agent waits for something is in Working, marked **Waiting**, until the
wait is over and the agent has answered. Then it is back in the Inbox. This too is for the Pi's owners.

A session can also stay out of sight until something happens:

1. Tell the agent: "snooze this until PR 412 is merged, then deploy". It sets up the wait, snoozes the session until the
   wait's deadline and ends its turn. Or snooze it yourself.
2. When the PR is merged, the agent goes on and the session leaves Snoozed. The same happens at the wait's deadline, and
   when its script has been failing for an hour.

Only a wait does that: Automation's other schedules leave the snooze alone.

## New

New opens the start screen in the project of the last session you created. Sessions your agents created don't count, nor
do archived ones. It opens without a project if that session had none, or if you can't start sessions there any more.
The collapsed sidebar's New and the command menu's are Pi Roam's own and don't do this.

## Pull requests

<img alt="A session's four pull requests, listed beside its row" src="https://raw.githubusercontent.com/dbachelder/pi-roam-threads/main/screenshots/pull-requests.png" width="685">

A session gets a pull request when one of its agents opens or acts on it with `gh pr` (by its address), or when a person
sends its link. A list or a `gh pr view` doesn't count, and neither does one made on github.com or before this version.
The title and state come from the GitHub CLI, signed in on the machine the session works on. While the sidebar shows an
open one it is read again every 5 minutes, and at once after the session's own `gh pr merge` and the like.

## Differences from T3 Code

Not here: agents organizing other sessions than their own, pull requests found from the checked-out branch, manual order, thread groups and automatic settling. This
plugin is a separate project, not made by or affiliated with the T3 Code team.

## How it works

Each session carries four private marks of yours (`contract.ts`). The server selects rows by them; `grouping.ts` decides
the group on the page, which knows the time and your open requests. When a snooze ends, an open page stores the return.

`worker.ts` tells the server when a wait is over, by the name of the input that wakes the agent (`waits.ts`).
`waits-server.ts` keeps the time and the page ends the snooze (`wait-over.tsx`), as the marks are yours to write.

`organize.ts` is the agents' tool. `orders-server.ts` keeps what it was asked for until a page of that person has set
the marks (`orders.tsx`).

The Automations tab is Automation's own component: a section another plugin adds to the coding app's rail gets a tab
when it carries `tab: { title, component }` (`RailTab` in `rail.tsx`). One that carries `waits` tells which sessions'
agents wait for something (`RailWaits`).

Pull requests take three parts: `worker.ts` finds them in what the agents run (`pulls.ts` has the rules),
`pulls-server.ts` stores them and asks `gh`, `pull-links.tsx` shows them. A row's first line is Pi Roam's own
`RailRowView`; `session-row.module.css` depends on that view's markup, so look at it after a Pi Roam update.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

To release, raise the version in `package.json` (and its lockfile) and `plugin.json`, and add its section to
`CHANGELOG.md`. Once that is on `main` and the checks pass, `.github/workflows/ci.yml` publishes it to npm and makes the
GitHub release.

## License

[MIT](LICENSE)
