# @fluxgantt/mcp

An MIT [Model Context Protocol](https://modelcontextprotocol.io) server over the headless FluxGantt
engine, so an AI assistant can load a project plan, edit it, compute the critical path and find
schedule conflicts. Transport: stdio. **Private package: not published to npm.**

## Run it

```bash
pnpm install
pnpm build            # builds @fluxgantt/core, then this package
node packages/mcp/dist/cli.js
```

Register it in an MCP client, with the absolute path of your clone:

```json
{
  "mcpServers": {
    "fluxgantt": { "command": "node", "args": ["/path/to/fluxgantt/packages/mcp/dist/cli.js"] }
  }
}
```

Node >= 22.19. Where Temporal is not native, the server loads `@js-temporal/polyfill` itself.

## Tools

| Tool | Arguments | What it does |
|---|---|---|
| `load_plan` | `format`, `data`, `calendar?`, `schedulingMode?`, `replace?` | Replace the plan from JSON or CSV text |
| `validate_plan` | `format`, `data`, `calendar?`, `schedulingMode?` | Same checks, nothing loaded |
| `get_plan` | `offset?`, `limit?` | Calendar, tasks, their dependencies |
| `add_task` | `name`, `start`, `end` or `duration`, ... | Add a task |
| `update_task` | `id` and the fields to change | `start` alone moves, `end` alone resizes, `duration` alone recomputes `end` |
| `remove_task` | `id` | Remove it with its sub-tasks and dependencies |
| `link_tasks` | `from`, `to`, `type?`, `lag?` | Add an FS/SS/FF/SF dependency; cycles are rejected |
| `unlink_tasks` | `from`, `to` | Remove it |
| `compute_critical_path` | `offset?`, `limit?` | Critical task ids, project end, early/late dates, slack |
| `detect_conflicts` | `offset?`, `limit?` | `dependency-violation`, `outside-parent`, `invalid-span` |
| `undo`, `redo` | none | Since the last load |
| `export_plan` | `format` (`json` or `csv`) | The whole plan |

There is no SVG or PNG export: FluxGantt renders those from a chart mounted in a DOM.

Durations and lags are **working hours** of the plan calendar (default Monday to Friday 09:00-17:00
UTC). A date without a time means 00:00, so a date-only `end` is exclusive.

```json
{
  "tasks": [
    { "id": "design", "name": "Design", "start": "2026-01-05T09:00", "end": "2026-01-06T17:00", "progress": 0, "type": "task" },
    { "id": "build", "name": "Build", "start": "2026-01-07T09:00", "end": "2026-01-09T17:00", "progress": 0, "type": "task" }
  ],
  "dependencies": [{ "from": "design", "to": "build", "type": "FS" }]
}
```

## State and security

- One plan per server process, in memory. Call `export_plan` to keep it.
- No tool reads or writes files, opens connections or evaluates code: data goes in and out inline.
- Inputs are schema-validated (unknown keys rejected) and capped: 2,000 tasks, 5,000 dependencies,
  1,000,000 characters per load, dates in 1970..2100, at least 4 working hours per week, and a
  bound on the calendar days a plan makes the engine walk. A plan near that bound can take tens of
  seconds to schedule with the polyfill, during which the server answers nothing else. Each extra
  working window per day makes the same plan count for more, and so do holidays: every task or lag
  is charged the most holidays it could have to step over, so a calendar with a very long closure
  only takes a small plan.
- `add_task` and `update_task` reject an `end` before `start`, and an `end` and `duration` that
  disagree.
- Control, bidirectional-override, invisible, tag and supplementary variation-selector characters
  (U+E0100-E01EF, which also rules out ideographic variation sequences) are rejected in ids, names,
  notes and `meta`. The emoji selectors U+FE0E/FE0F and the joiners are kept.
- Task names and notes are returned to the model as data. A plan from an untrusted source can
  contain text that tries to instruct the model; review destructive calls in your MCP client.
