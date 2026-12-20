# Native tasks-md lint action

Validate `TASKS.md` files against the [tasks.md spec](https://github.com/tasksmd/tasks.md).

## Usage

Use a runner with stable Rust and Cargo. The action builds the locked crate from the action checkout. The old npm `version` input is retired. Pin the action revision to select the linter.

```yaml
- uses: tasksmd/tasks.md/.github/actions/lint@main
```

### With options

The action and [reusable workflow](../../workflows/tasks-lint.yml) accept the same lint inputs.
Pass literal paths separated by spaces. Replace `examples/*.md` with `examples/`
to include direct Markdown files and nested `TASKS.md` queues. Move flags such as
`--require-prereg` out of `paths` and set the corresponding boolean input.

```yaml
- uses: tasksmd/tasks.md/.github/actions/lint@main
  with:
    paths: "TASKS.md packages/"
    fix: true
    require-prereg: true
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
| `paths` | Literal files or directories separated by spaces | `TASKS.md` |
| `fix` | Apply deterministic fixes in the checkout | `false` |
| `require-prereg` | Check the five pre-registration fields on tasks with IDs | `false` |
