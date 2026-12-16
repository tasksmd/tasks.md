# Native tasks-md lint action

Validate `TASKS.md` files against the [tasks.md spec](https://github.com/tasksmd/tasks.md).

## Usage

Use a runner with stable Rust and Cargo. The action builds the locked crate from the action checkout. The old npm `version` input is retired. Pin the action revision to select the linter.

```yaml
- uses: tasksmd/tasks.md/.github/actions/lint@main
```

### With options

```yaml
- uses: tasksmd/tasks.md/.github/actions/lint@main
  with:
    paths: "TASKS.md examples/"
    fix: true
```

### Full workflow example

```yaml
name: Lint TASKS.md
on: [push, pull_request]

jobs:
  lint:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
      - uses: tasksmd/tasks.md/.github/actions/lint@main
```

## Inputs

| Input | Description | Default |
|-------|-------------|---------|
| `paths` | Space-separated paths to lint | `TASKS.md` |
| `fix` | Apply deterministic fixes in the checkout | `false` |
