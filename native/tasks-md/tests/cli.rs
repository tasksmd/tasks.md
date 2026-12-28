//! Run the built `tasks-md` binary the way a user or a check script does.

use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};

const FIELDS: [&str; 5] = ["Hypothesis", "Measurement", "Success", "Pivot", "Anchor"];
const BIN: &str = env!("CARGO_BIN_EXE_tasks-md");

/// The acceptance fixture: an Issue Form body, with one field left out or left blank.
fn form(skip: Option<&str>, blank: Option<&str>) -> String {
    let mut out = String::new();
    for f in FIELDS {
        if Some(f) == skip {
            continue;
        }
        if Some(f) == blank {
            out.push_str(&format!("### {f}\n\n_No response_\n\n"));
        } else {
            out.push_str(&format!("### {f}\n\nvalue for {f}\n\n"));
        }
    }
    out
}

fn write_body(name: &str, body: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("tasks-md-cli-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join(name);
    std::fs::write(&path, body).unwrap();
    path
}

fn run(args: &[&str], stdin: Option<&str>) -> Output {
    let mut child = Command::new(BIN)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    {
        let mut pipe = child.stdin.take().unwrap();
        if let Some(body) = stdin {
            pipe.write_all(body.as_bytes()).unwrap();
        }
    }
    child.wait_with_output().unwrap()
}

fn check_file(name: &str, body: &str) -> Output {
    let path = write_body(name, body);
    run(&["check-issue", path.to_str().unwrap()], None)
}

fn stderr(out: &Output) -> String {
    String::from_utf8_lossy(&out.stderr).into_owned()
}

#[test]
fn complete_form_body_passes() {
    let out = check_file("complete.md", &form(None, None));
    assert_eq!(out.status.code(), Some(0), "{}", stderr(&out));
    assert_eq!(
        String::from_utf8_lossy(&out.stdout).trim(),
        "ok: all five fields filled"
    );
}

#[test]
fn each_omitted_field_fails() {
    for f in FIELDS {
        let out = check_file(&format!("omit-{f}.md"), &form(Some(f), None));
        assert_eq!(out.status.code(), Some(1), "omitted {f} passed");
        assert_eq!(stderr(&out).trim(), format!("missing: {f}"));
    }
}

#[test]
fn each_no_response_field_fails() {
    for f in FIELDS {
        let out = check_file(&format!("blank-{f}.md"), &form(None, Some(f)));
        assert_eq!(out.status.code(), Some(1), "blank {f} passed");
        assert_eq!(stderr(&out).trim(), format!("blank: {f}"));
    }
}

#[test]
fn whitespace_only_field_fails() {
    let body = form(None, None).replace("value for Success", "  \t  ");
    let out = check_file("whitespace.md", &body);
    assert_eq!(out.status.code(), Some(1));
    assert_eq!(stderr(&out).trim(), "blank: Success");
}

#[test]
fn bullet_body_complete_passes_and_blank_fails() {
    let good = "- **Hypothesis**: a\n- **Measurement**: b\n- **Success**: c\n- **Pivot:** d\n- **Anchor**: e\n";
    assert_eq!(check_file("bullets.md", good).status.code(), Some(0));
    let bad = good.replace("- **Pivot:** d", "- **Pivot:**");
    let out = check_file("bullets-bad.md", &bad);
    assert_eq!(out.status.code(), Some(1));
    assert_eq!(stderr(&out).trim(), "blank: Pivot");
}

#[test]
fn stdin_body_is_read_with_dash() {
    assert_eq!(
        run(&["check-issue", "-"], Some(&form(None, None)))
            .status
            .code(),
        Some(0)
    );
    let out = run(&["check-issue", "-"], Some(&form(Some("Anchor"), None)));
    assert_eq!(out.status.code(), Some(1));
    assert_eq!(stderr(&out).trim(), "missing: Anchor");
}

#[test]
fn missing_file_is_a_read_error() {
    let out = run(&["check-issue", "/nonexistent/tasks-md/body.md"], None);
    assert_eq!(out.status.code(), Some(2));
    assert!(stderr(&out).contains("cannot read"));
}

#[test]
fn usage_errors_exit_2() {
    assert_eq!(run(&[], None).status.code(), Some(2));
    assert_eq!(run(&["frobnicate"], None).status.code(), Some(2));
    assert_eq!(run(&["check-issue"], None).status.code(), Some(2));
    assert_eq!(run(&["check-issue", "a", "b"], None).status.code(), Some(2));
}

#[test]
fn help_and_version_exit_0() {
    for flag in ["help", "--help", "-h"] {
        let out = run(&[flag], None);
        assert_eq!(out.status.code(), Some(0));
        assert!(String::from_utf8_lossy(&out.stdout).contains("check-issue"));
    }
    let out = run(&["--version"], None);
    assert_eq!(out.status.code(), Some(0));
    assert!(String::from_utf8_lossy(&out.stdout).starts_with("tasks-md "));
}

#[test]
fn lint_resolves_ids_after_fixes_and_reports_both_files() {
    let a = write_body("a.md", "# Tasks\n## P0\n- [ ] A\n  **ID**: shared\n");
    let b = write_body("b.md", "# Tasks\n## P1\n- [ ] B\n  - **ID**: shared\n");
    let out = run(
        &["lint", "--fix", a.to_str().unwrap(), b.to_str().unwrap()],
        None,
    );
    assert_eq!(out.status.code(), Some(1));
    assert!(stderr(&out).contains("b.md:4: duplicate ID 'shared'"));
    assert!(stderr(&out).contains("a.md:4"));
    assert_eq!(
        run(&["lint", a.to_str().unwrap()], None).status.code(),
        Some(0)
    );
    let usage = run(&["lint"], None);
    assert_eq!(usage.status.code(), Some(2));
    assert!(usage.stdout.starts_with(b"Usage: tasks-md lint "));
}
