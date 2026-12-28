//! File lint runs syntax checks before resolving IDs across the whole workspace.
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

macro_rules! re {
    ($pattern:literal) => {{
        static RE: std::sync::LazyLock<regex_lite::Regex> =
            std::sync::LazyLock::new(|| regex_lite::Regex::new($pattern).unwrap());
        &*RE
    }};
}

mod backend;
mod optional;
mod prereg;
mod syntax;
mod tasks;

const USAGE: &str = "Usage: tasks-md lint [--fix] [--require-prereg] [--prereg-allowlist=<file>] <file|directory> [file|directory...]

Validates TASKS.md files against the spec.
Options:
  --fix                       Auto-fix removable issues (completed tasks)
  --require-prereg            Enforce rule-#9 pre-registration fields on every task block
                              (**Hypothesis**, **Success**/**Acceptance**, **Pivot**, **Measurement**, **Anchor**)
  --prereg-allowlist=<file>   Allowlist file (one ID per line) for grandfathered tasks
Exits 0 on success, 1 on validation errors, 2 on usage errors.";

fn discover(dir: &Path, top: bool, files: &mut Vec<PathBuf>) -> std::io::Result<()> {
    let mut entries = fs::read_dir(dir)?.collect::<Result<Vec<_>, _>>()?;
    entries.sort_by_cached_key(|e| e.file_name().to_ascii_lowercase());
    for entry in entries {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let kind = entry.file_type()?;
        if kind.is_dir() && !matches!(&*name, ".git" | "node_modules") {
            discover(&entry.path(), false, files)?;
        } else if kind.is_file()
            && (top || name == "TASKS.md")
            && name.ends_with(".md")
            && !matches!(
                name.to_ascii_lowercase().as_str(),
                "readme.md" | "license.md" | "changelog.md" | "contributing.md"
            )
        {
            files.push(entry.path());
        }
    }
    Ok(())
}

#[derive(Default)]
struct Report {
    errors: usize,
    fixed: usize,
    ids: HashMap<String, (String, usize)>,
    blockers: Vec<(String, String, usize)>,
}

impl Report {
    fn error(&mut self, file: &str, line: usize, message: impl std::fmt::Display) {
        eprintln!("ERROR: {file}:{line}: {message}");
        self.errors += 1;
    }
}

pub fn run(args: &[String]) -> ExitCode {
    if args.iter().any(|a| a == "--help") {
        println!("{USAGE}");
        println!("  --require-fields      Require Why, What, Start here and Ambition on each task");
        println!("  --check-touches       Require repo-relative globs in Touches");
        println!("  --check-citations     Check local task links and file:line citations");
        println!("  --check-ui-priority   Require P2 or higher for tasks tagged ui");
        return ExitCode::SUCCESS;
    }
    let usage = ExitCode::from(2);
    let paths: Vec<_> = args.iter().filter(|a| !a.starts_with("--")).collect();
    if paths.is_empty() {
        println!("{USAGE}");
        return usage;
    }
    let mut files = vec![];
    for arg in paths {
        let mut path = PathBuf::new();
        let absolute = std::path::absolute(arg).unwrap_or_else(|_| arg.into());
        for part in absolute.components() {
            if part == std::path::Component::ParentDir {
                path.pop();
            } else {
                path.push(part);
            }
        }
        if !path.exists() {
            eprintln!("Not found: {}", path.display());
            return usage;
        }
        if path.is_file() {
            files.push(path);
        } else if path.is_dir() && discover(&path, true, &mut files).is_err() {
            eprintln!("Cannot read: {}", path.display());
            return usage;
        }
    }
    if files.is_empty() {
        eprintln!("No .md files found in the specified paths.");
        return usage;
    }

    let options = optional::Options {
        require_fields: args.iter().any(|a| a == "--require-fields"),
        touches: args.iter().any(|a| a == "--check-touches"),
        citations: args.iter().any(|a| a == "--check-citations"),
        ui_priority: args.iter().any(|a| a == "--check-ui-priority"),
    };
    let fix = args.iter().any(|a| a == "--fix");
    let require = args.iter().any(|a| a == "--require-prereg");
    let mut report = Report::default();
    let mut checked = 0;
    let mut queues = vec![];
    for path in files {
        let file = path.display().to_string();
        let Ok(mut content) = fs::read_to_string(&path) else {
            eprintln!("Cannot read: {file}");
            report.errors += 1;
            continue;
        };
        checked += 1;
        if path.ends_with("TASKS.md") {
            if let Err(message) = backend::check(&path, &content) {
                report.error(&file, 1, message);
            }
        }
        if let Some(cleaned) = report.syntax(&file, &content, fix, &options) {
            if fs::write(&path, &cleaned).is_err() {
                eprintln!("Cannot write: {file}");
                return ExitCode::FAILURE;
            }
            content = cleaned;
        }
        report.index(&file, &content);
        if require {
            queues.push((file, content));
        }
    }
    for (id, file, line) in std::mem::take(&mut report.blockers) {
        if !id.contains('#') && !id.contains("::") && !report.ids.contains_key(&id) {
            report.error(&file, line, format!("blocked-by references unknown ID '{id}'; remove the **Blocked by** entry or add a task with that ID"));
        }
    }
    let mut summary = prereg::Summary::default();
    if require {
        let mut allowed = HashSet::new();
        if let Some(path) = args
            .iter()
            .rev()
            .find_map(|a| a.strip_prefix("--prereg-allowlist="))
            .filter(|p| !p.is_empty())
        {
            let Ok(list) = fs::read_to_string(path) else {
                eprintln!("Cannot read: {path}");
                return ExitCode::FAILURE;
            };
            for line in list.lines() {
                allowed.insert(line.split('#').next().unwrap().trim().to_owned());
            }
        }
        for (file, content) in queues {
            summary.check(&file, &content, &allowed);
        }
        report.errors += summary.blocking;
    }
    let errors = report.errors;
    let fixed = report.fixed;
    if fixed > 0 {
        println!(
            "\nChecked {checked} file(s), fixed {fixed} issue(s), {errors} remaining error(s)"
        );
    } else {
        println!("\nChecked {checked} file(s), found {errors} error(s)");
    }
    if require {
        summary.print();
    }
    ExitCode::from(u8::from(errors > 0))
}
