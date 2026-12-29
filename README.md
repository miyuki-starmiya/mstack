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

The two manifests must carry the same `name`, `version`, `description` and `license`. Bump the version in both, then check:

```sh
node scripts/validate.mjs
claude plugin validate .
```

CI runs both checks on every pull request.

## References

- [gstack](https://github.com/garrytan/gstack): a Claude Code plugin with its own marketplace (`.claude-plugin/marketplace.json`).
- [pstack](https://github.com/cursor/plugins/tree/main/pstack): a plugin for both Cursor and Claude Code, with a manifest for each.

## License

MIT
