//! `tasks-md`: native checks for tasks.md task issues.
//!
//! Exit codes: 0 pass, 1 the body has problems, 2 usage or read error.

mod check;

use std::io::Read;
use std::process::ExitCode;

const USAGE: &str = "\
Usage: tasks-md <command>

Commands:
  check-issue <file|->  Check that an issue body fills Hypothesis, Measurement,
                        Success, Pivot and Anchor. `-` reads stdin.
  help                  Print this help.

Options:
  -h, --help            Print this help.
  -V, --version         Print the version.

Exit codes: 0 pass, 1 the body has problems, 2 usage or read error.";

fn usage_error(message: &str) -> ExitCode {
    eprintln!("tasks-md: {message}\n\n{USAGE}");
    ExitCode::from(2)
}

fn read_body(source: &str) -> std::io::Result<String> {
    if source == "-" {
        let mut body = String::new();
        std::io::stdin().read_to_string(&mut body)?;
        Ok(body)
    } else {
        std::fs::read_to_string(source)
    }
}

fn check_issue(args: &[String]) -> ExitCode {
    let [source] = args else {
        return usage_error("check-issue needs exactly one file, or `-` for stdin");
    };
    let body = match read_body(source) {
        Ok(body) => body,
        Err(err) => {
            eprintln!("tasks-md: cannot read {source}: {err}");
            return ExitCode::from(2);
        }
    };
    let problems = check::check(&body);
    if problems.is_empty() {
        println!("ok: all five fields filled");
        return ExitCode::SUCCESS;
    }
    for problem in problems {
        eprintln!("{problem}");
    }
    ExitCode::from(1)
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("check-issue") => check_issue(&args[1..]),
        Some("help" | "-h" | "--help") => {
            println!("{USAGE}");
            ExitCode::SUCCESS
        }
        Some("-V" | "--version") => {
            println!("tasks-md {}", env!("CARGO_PKG_VERSION"));
            ExitCode::SUCCESS
        }
        Some(other) => usage_error(&format!("unknown command `{other}`")),
        None => usage_error("no command given"),
    }
}
