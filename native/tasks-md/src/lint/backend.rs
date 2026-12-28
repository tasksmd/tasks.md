use std::{fs, path::Path};

fn yaml(text: &str) -> Option<String> {
    for line in text.split('\n').rev() {
        let Some(m) = re!(r"^task_backend\s*:\s*(.*)$").captures(line) else {
            continue;
        };
        let raw = re!(r"\s+#.*$").replace(&m[1], "");
        let v = raw.trim();
        if matches!(v, "" | "|" | ">") {
            continue;
        }
        for quote in ['\'', '"'] {
            if let Some(s) = v.strip_prefix(quote).and_then(|s| s.strip_suffix(quote)) {
                return Some(s.to_owned());
            }
        }
        return Some(v.to_owned());
    }
    None
}

pub fn check(path: &Path, text: &str) -> Result<(), String> {
    let dir = path.parent().unwrap();
    let root = dir.canonicalize().map_err(|e| e.to_string())?;
    if root
        .ancestors()
        .find(|p| p.join(".git").exists())
        .is_some_and(|p| p != root)
    {
        return Ok(());
    }
    let mut declarations = vec![];
    let agent = ["Agentfile.yaml", "Agentfile.yml", "Agentfile"]
        .into_iter()
        .find(|p| root.join(p).exists());
    for name in agent.into_iter().chain([".agents/tasks.config.yaml"]) {
        let path = root.join(name);
        if path.exists() {
            if let Some(value) = yaml(&fs::read_to_string(path).map_err(|e| e.to_string())?) {
                declarations.push((name, value));
            }
        }
    }
    let config = root.join(".tasksmd.json");
    if config.exists() {
        let data = fs::read_to_string(&config)
            .ok()
            .and_then(|s| json::parse(&s).ok())
            .ok_or_else(|| format!(".tasksmd.json is not valid JSON (at {}); check for missing quotes or trailing commas", config.display()))?;
        if let Some(value) = data["backend"].as_str() {
            declarations.push((".tasksmd.json", value.to_owned()));
        }
    }
    let known = ["tasks-md", "git-native", "github-issues", "jira"];
    for (name, value) in &declarations {
        if !known.contains(&value.as_str()) {
            return Err(format!(
                r#"Unknown task backend "{value}" in {name}. Use "tasks-md", "git-native", "github-issues", "jira"."#
            ));
        }
    }
    let Some((source, backend)) = declarations.first() else {
        return Ok(());
    };
    if declarations.iter().any(|(_, v)| v != backend) {
        let list = declarations
            .iter()
            .map(|(n, v)| format!(r#"{n} says "{v}""#))
            .collect::<Vec<_>>()
            .join(", ");
        return Err(format!("Conflicting task backend declarations: {list}. A repo must declare one source of tasks; make them agree or remove all but one."));
    }
    if matches!(backend.as_str(), "github-issues" | "jira") {
        let count = super::tasks::parse(text).len();
        if count > 0 {
            return Err(format!("{source} declares task_backend: {backend}, but TASKS.md still holds {count} task(s). A repo has one source of tasks: move them to {backend} (tasks migrate --to {backend}) and delete TASKS.md, or change the declaration."));
        }
    }
    Ok(())
}
