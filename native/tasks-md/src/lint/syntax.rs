use super::Report;
use std::collections::HashMap;

pub fn priority(line: &str) -> Option<i32> {
    re!(r"^##\s+P([0-3])$")
        .captures(line)
        .map(|m| m[1].parse().unwrap())
}

pub fn task(line: &str) -> bool {
    re!(r"^-\s+\[\s?\]\s+[^\r\n]+$").is_match(line)
}

impl Report {
    fn directives(&mut self, file: &str, n: usize, line: &str, comment: &mut bool) {
        let mut error = |msg: &str| self.error(file, n, msg);
        if line.contains("<!--") {
            *comment = true;
        }
        if line.contains("-->") {
            *comment = false;
        }
        if !*comment
            && !line.contains("<!--")
            && re!(r"(?i)policy\s*:").is_match(line)
            && !re!(r"^(\s+-\s+\*\*|\s{4}|-\s+\[.\])").is_match(line)
        {
            error("policy directive found outside HTML comment; wrap it in <!-- policy: ... -->");
        }
        if re!(r"(?i)<!--\s*policy\s*:\s*-->").is_match(line) {
            error("policy directive has empty text; add a directive after 'policy:'");
        }
        if re!(r"^\s+-\s+\*\*Blocked\*\*:\s*$").is_match(line) {
            error("**Blocked** must have a non-empty reason (e.g. 'needs-user-approval — ...'); remove the field if the task is no longer blocked");
        }
        if re!(r"^\s+-\s+\*\*Blocked\*\*:.*DELIVERED").is_match(line) {
            error("**Blocked** reason says DELIVERED; the work shipped, so complete and remove the task instead of keeping a stale block");
        }
        if re!(r"^\s+-\s+\*\*Research\*\*:\s*$").is_match(line) {
            error("**Research** must have a non-empty value (research notes or a dated subheading); remove the field if there are no notes yet");
        }
        if let Some(m) = re!(r"^\s+-\s+\*\*Last-enriched\*\*:\s*([^\r]*)$").captures(line) {
            let v = m[1].trim();
            if v.is_empty() {
                error("**Last-enriched** must be an ISO date (YYYY-MM-DD); remove the field if the task hasn't been enriched");
            } else if !re!(r"^\d{4}-\d{2}-\d{2}$").is_match(v) {
                error(&format!(
                    "**Last-enriched** must be an ISO date (YYYY-MM-DD), got '{v}'"
                ));
            }
        }
    }

    pub fn syntax(
        &mut self,
        file: &str,
        text: &str,
        fix: bool,
        options: &super::optional::Options,
    ) -> Option<String> {
        let mut lines = text.split('\n').enumerate().peekable();
        let header = lines.next().unwrap().1;
        if header != "# Tasks" {
            self.error(
                file,
                1,
                format!("first line must be '# Tasks', got '{header}'"),
            );
        }
        let mut output = vec![header.to_owned()];
        let mut fixed = 0;
        let mut last = -1;
        let mut in_task = false;
        let mut comment = false;
        let mut required = super::optional::RequiredFields::default();
        let mut fields = HashMap::new();
        while let Some((i, line)) = lines.next() {
            let n = i + 1;
            if options.require_fields {
                if task(line) {
                    required.finish(self, file);
                    required.start(n);
                } else if line.starts_with("## ") || re!(r"^-\s+\[x\]\s").is_match(line) {
                    required.finish(self, file);
                }
            }
            self.directives(file, n, line, &mut comment);
            let mut error = |msg: &str| self.error(file, n, msg);
            let mut normalized = std::borrow::Cow::Borrowed(line);
            if let Some(p) = priority(line) {
                if p <= last {
                    error(&format!("priority heading P{p} out of order (after P{last}); reorder so P0 < P1 < P2 < P3"));
                }
                last = p;
                in_task = false;
                fields.clear();
            } else if re!(r"^##\s+P([4-9]|\d{2})").is_match(line) {
                error(&format!(
                    "invalid priority heading '{line}' (must be P0-P3)"
                ));
            } else if re!(r"^-\s+\[x\]\s").is_match(line) {
                if fix {
                    while let Some((_, next)) =
                        lines.next_if(|(_, s)| s.trim().is_empty() || re!(r"^\s{2}").is_match(s))
                    {
                        if next.trim().is_empty() {
                            break;
                        }
                    }
                    fixed += 1;
                    println!("FIX: {file}:{n}: removed completed task");
                    continue;
                }
                error("completed task should be removed, not checked off");
            } else if task(line) {
                if last < 0 {
                    error("task found before any priority heading; add a '## P0'-'## P3' heading first");
                }
                in_task = true;
                fields.clear();
            } else if last >= 0
                && re!(r"^-\s+").is_match(line)
                && !re!(r"^-\s+\[.\]\s").is_match(line)
            {
                error(&format!(
                    "task must use checkbox format '- [ ]', got '{line}'"
                ));
            } else if re!(r"^\s{2}").is_match(line) {
                if let Some(m) =
                    re!(r"^(\s{2,})(\*\*[A-Z][A-Za-z0-9 -]*\*\*:\s[^\r]*)$").captures(line)
                {
                    normalized = format!("{}- {}", &m[1], &m[2]).into();
                    if in_task && fix {
                        fixed += 1;
                        println!("FIX: {file}:{n}: added list dash to metadata field");
                    } else if in_task {
                        error("metadata field must be a list item ('  - **Field**: value'); parsers ignore bare '**Field**:' lines");
                    }
                }
                if let Some(m) = re!(r"^(\s+)-\s+\*\*(.+?)\*\*:").captures(&normalized) {
                    let label = &m[2];
                    if !in_task {
                        error("orphaned metadata (no parent task); nest under a '- [ ]' task line or remove the line");
                    } else if m[1].len() <= 3 {
                        let value = &normalized[m.get(0).unwrap().end()..];
                        if options.require_fields {
                            required.record(label, value);
                        }
                        if let Some(msg) = options.field(label, value, last) {
                            error(msg);
                        }
                        let first = fields.entry(label.to_owned()).or_insert(n);
                        if *first != n {
                            error(&format!("duplicate **{label}** field in one task (first at line {first}); parsers keep one value — merge the two, or add the missing '- [ ]' line if a new task starts here"));
                        }
                    }
                }
            }
            if options.citations && in_task && (task(line) || line.starts_with("  ")) {
                self.citations(file, n, line);
            }
            if fix {
                let kept = if in_task { &normalized } else { line };
                output.push(kept.to_owned());
            }
        }
        required.finish(self, file);
        if comment {
            self.error(file, text.split('\n').count(), "unclosed HTML comment; close it with '-->' on the line that ends the comment block");
        }
        self.fixed += fixed;
        (fixed > 0).then(|| {
            output.dedup_by(|a, b| a.trim().is_empty() && b.trim().is_empty());
            output.join("\n")
        })
    }
}
