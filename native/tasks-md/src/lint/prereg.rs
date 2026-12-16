use std::collections::HashSet;

#[derive(Default)]
pub(super) struct Summary {
    scanned: usize,
    clean: usize,
    grandfathered: usize,
    pub blocking: usize,
}

fn value<'a>(body: &'a str, name: &str) -> Option<&'a str> {
    let (_, rest) = body.split_once(&format!("**{name}**:"))?;
    Some(rest.trim_start().split('\n').next().unwrap().trim())
}

impl Summary {
    pub fn check(&mut self, file: &str, text: &str, allowed: &HashSet<String>) {
        // Rule 9 uses ID-delimited blocks, independent of checkbox parsing.
        let mut heads = re!(r"(?m)^\s*-\s*\*\*ID\*\*:\s*([a-z0-9][a-z0-9-]*[a-z0-9])\s*$")
            .captures_iter(text)
            .peekable();
        let mut warnings = vec![];
        while let Some(head) = heads.next() {
            let id = &head[1];
            let end = heads
                .peek()
                .map_or(text.len(), |h| h.get(0).unwrap().start());
            let body = &text[head.get(0).unwrap().start()..end];
            self.scanned += 1;
            let success = value(body, "Success").or_else(|| value(body, "Acceptance"));
            let pivot = value(body, "Pivot");
            let measurement = value(body, "Measurement");
            let anchor = value(body, "Anchor");
            let missing: Vec<_> = [
                ("Hypothesis", value(body, "Hypothesis")),
                ("Success/Acceptance", success),
                ("Pivot", pivot),
                ("Measurement", measurement),
                ("Anchor", anchor),
            ]
            .into_iter()
            .filter_map(|(k, v)| v.is_none().then_some(k))
            .collect();
            if !missing.is_empty() {
                if allowed.contains(id) {
                    self.grandfathered += 1;
                } else {
                    self.blocking += 1;
                    eprintln!("ERROR: {file}: rule-#9 task '{id}' missing {}; add the field(s) — see https://github.com/tasksmd/tasks.md/blob/main/spec.md#rule-9-pre-registration-block", missing.join(", "));
                }
                continue;
            }
            self.clean += 1;
            let mut messages = vec![];
            if !re!(r"`[^`]+`").is_match(measurement.unwrap()) {
                messages.push("Measurement has no runnable command in backticks");
            }
            if success != Some("") && success == pivot {
                messages
                    .push("Pivot repeats the Success threshold; give it its own lower threshold");
            }
            if !re!(r"\b(19|20)\d{2}\b|https?://|\b10\.\d{4,}/").is_match(anchor.unwrap()) {
                messages.push("Anchor names no primary source (author and year, URL, or DOI)");
            }
            if !messages.is_empty() {
                warnings.push(format!(
                    "WARN: {file}: rule-#9 task '{id}': {}",
                    messages.join("; ")
                ));
            }
        }
        for warning in warnings {
            eprintln!("{warning}");
        }
    }

    pub fn print(&self) {
        println!("rule-#9 pre-registration: scanned {} block(s); clean={}, grandfathered={}, blocking={}", self.scanned, self.clean, self.grandfathered, self.blocking);
    }
}
