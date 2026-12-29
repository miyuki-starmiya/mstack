# mstack

Agent skills distributed as a plugin for both Claude Code and Cursor. One repository holds a single plugin at its root: the skills live in `skills/`, and each harness reads its own manifest (`.claude-plugin/plugin.json` for Claude Code, `.cursor-plugin/plugin.json` for Cursor).

## Install

### Claude Code

```text
/plugin marketplace add miyuki-starmiya/mstack
/plugin install mstack@mstack
```

### Cursor

The install steps for Cursor are still being confirmed.

## Development

The two manifests must carry the same `name`, `version`, `description` and `license`. Bump the version in both, then check:

```sh
node scripts/validate.mjs
claude plugin validate .
```

CI runs both checks on every pull request.

## License

MIT
