use super::Report;
use std::path::Path;

pub(super) struct Options {
    pub require_fields: bool,
    pub touches: bool,
    pub citations: bool,
    pub ui_priority: bool,
}

#[derive(Default)]
pub(super) struct RequiredFields {
    line: usize,
    missing: Vec<&'static str>,
}

impl RequiredFields {
    pub fn start(&mut self, line: usize) {
        self.line = line;
        self.missing
            .extend(["Why", "What", "Start here", "Ambition"]);
    }

    pub fn record(&mut self, label: &str, value: &str) {
        if !value.trim().is_empty() {
            self.missing
                .retain(|name| !name.eq_ignore_ascii_case(label));
        }
    }

    pub fn finish(&mut self, report: &mut Report, file: &str) {
        if !self.missing.is_empty() {
            report.error(
                file,
                self.line,
                format!("missing fields: {}", self.missing.join(", ")),
            );
            self.missing.clear();
        }
    }
}

fn relative_glob(item: &str) -> bool {
    let item = item.trim();
    let glob = item
        .strip_prefix('`')
        .and_then(|s| s.strip_suffix('`'))
        .unwrap_or(item);
    !glob.starts_with('~')
        && !glob.contains(['`', '\\', ':', ';'])
        && !glob.contains(char::is_whitespace)
        && glob.split('/').all(|part| !matches!(part, "" | "." | ".."))
}

impl Options {
    pub fn field(&self, label: &str, value: &str, priority: i32) -> Option<&'static str> {
        if self.touches
            && label.eq_ignore_ascii_case("Touches")
            && !value.split(',').all(relative_glob)
        {
            return Some("**Touches** must list comma-separated repo-relative globs");
        }
        if self.ui_priority
            && priority == 3
            && label.eq_ignore_ascii_case("Tags")
            && value
                .split(',')
                .any(|tag| tag.trim().eq_ignore_ascii_case("ui"))
        {
            return Some("tasks tagged ui must be P2 or higher");
        }
        None
    }
}

impl Report {
    pub fn citations(&mut self, file: &str, n: usize, line: &str) {
        let dir = Path::new(file).parent().unwrap();
        // Markdown links are relative to the document. Code citations with
        // line numbers use the repository root, like compiler diagnostics.
        let citations = re!(r"\[[^\]]*\]\(([^)\s]+)\)|`([^`\s:]+):[0-9]+(?:-[0-9]+)?`");
        for m in citations.captures_iter(line) {
            let (base, target) = if let Some(link) = m.get(1) {
                (dir, link.as_str())
            } else {
                let root = dir
                    .ancestors()
                    .find(|p| p.join(".git").exists())
                    .unwrap_or(dir);
                (root, &m[2])
            };
            let path = target.split(['#', '?']).next().unwrap();
            if path.is_empty() || path.contains(':') || path.starts_with("//") {
                continue;
            }
            if !base.join(path).is_file() {
                self.error(file, n, format!("citation points to missing file '{path}'"));
            }
        }
    }
}
