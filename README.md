# mstack

Agent skills distributed as a plugin for both Claude Code and Cursor. One repository holds a single plugin at its root: the skills live in `skills/`, and each harness reads its own manifest (`.claude-plugin/plugin.json` for Claude Code, `.cursor-plugin/plugin.json` for Cursor).

## Install

### Claude Code

```text
/plugin marketplace add miyuki-starmiya/mstack
/plugin install mstack@mstack
```

### Cursor

Cursor cannot install a plugin from a GitHub URL in the editor. Copy the repository into the local plugins folder instead:

```sh
git clone https://github.com/miyuki-starmiya/mstack ~/.cursor/plugins/local/mstack
```

Then run **Developer: Reload Window**. On Enterprise plans, an admin must first turn on "Allow local plugin imports".

The Cursor CLI can add this repository as a marketplace. Run `cursor-agent`, type `/plugin`, and install mstack from the Marketplace tab:

```sh
cursor-agent plugin marketplace add https://github.com/miyuki-starmiya/mstack
```

On Teams and Enterprise plans, an admin can import this repository under Dashboard → Plugins & MCPs → Import from a repository.

## Development

A pre-commit hook run by [lefthook](https://lefthook.dev) runs `node scripts/validate.mjs` and `claude plugin validate .`. It needs [mise](https://mise.jdx.dev) and the `claude` command. To turn it on in your clone:

```sh
mise install
mise exec -- npm install
```

`npm install` installs lefthook and writes the hook to `.git/hooks`. All worktrees of the clone share that hook. Do not commit a lockfile: Claude Code installs the dependencies of a plugin that has one, so everyone who installs mstack would download lefthook.

The two manifests must carry the same `name`, `version`, `description` and `license`. Bump the version in both, then check:

```sh
node scripts/validate.mjs
claude plugin validate .
```

## References

- [gstack](https://github.com/garrytan/gstack): a Claude Code plugin with its own marketplace (`.claude-plugin/marketplace.json`).
- [pstack](https://github.com/cursor/plugins/tree/main/pstack): a plugin for both Cursor and Claude Code, with a manifest for each.

## License

MIT
