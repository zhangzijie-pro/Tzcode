//! Detect editor language id from path / content (Monaco language ids).

pub fn detect_language(path: &str, content: Option<&str>) -> String {
    let lower = path.to_lowercase();
    let ext = std::path::Path::new(&lower)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    let name = std::path::Path::new(&lower)
        .file_name()
        .and_then(|e| e.to_str())
        .unwrap_or("");

    let by_name = match name {
        "dockerfile" | "dockerfile.dev" => Some("dockerfile"),
        "makefile" | "gnumakefile" => Some("makefile"),
        "cmakelists.txt" => Some("cmake"),
        "cargo.toml" | "pyproject.toml" => Some("toml"),
        ".gitignore" | ".dockerignore" => Some("ignore"),
        "readme" => Some("markdown"),
        _ => None,
    };
    if let Some(l) = by_name {
        return l.to_string();
    }

    let by_ext = match ext {
        "rs" => "rust",
        "ts" | "mts" | "cts" => "typescript",
        "tsx" => "typescriptreact",
        "js" | "mjs" | "cjs" => "javascript",
        "jsx" => "javascriptreact",
        "py" | "pyw" => "python",
        "go" => "go",
        "java" => "java",
        "kt" | "kts" => "kotlin",
        "c" | "h" => "c",
        "cpp" | "cc" | "cxx" | "hpp" | "hxx" => "cpp",
        "cs" => "csharp",
        "rb" => "ruby",
        "php" => "php",
        "swift" => "swift",
        "scala" => "scala",
        "sh" | "bash" | "zsh" => "shell",
        "ps1" => "powershell",
        "sql" => "sql",
        "html" | "htm" => "html",
        "css" => "css",
        "scss" => "scss",
        "less" => "less",
        "json" => "json",
        "jsonc" => "jsonc",
        "yaml" | "yml" => "yaml",
        "toml" => "toml",
        "xml" | "svg" => "xml",
        "md" | "markdown" | "mdx" => "markdown",
        "vue" => "vue",
        "svelte" => "svelte",
        "dart" => "dart",
        "r" => "r",
        "lua" => "lua",
        "proto" => "protobuf",
        "graphql" | "gql" => "graphql",
        "dockerfile" => "dockerfile",
        "tf" => "hcl",
        "ini" | "cfg" | "conf" => "ini",
        "csv" => "csv",
        "txt" | "log" => "plaintext",
        _ => "",
    };
    if !by_ext.is_empty() {
        return by_ext.to_string();
    }

    if let Some(c) = content {
        let head = c.lines().take(5).collect::<Vec<_>>().join("\n");
        if head.starts_with("#!") {
            if head.contains("python") {
                return "python".into();
            }
            if head.contains("node") {
                return "javascript".into();
            }
            if head.contains("bash") || head.contains("/sh") {
                return "shell".into();
            }
        }
        let t = c.trim_start();
        if t.starts_with('{') || t.starts_with('[') {
            return "json".into();
        }
        if t.starts_with("<!DOCTYPE") || t.starts_with("<html") {
            return "html".into();
        }
    }
    "plaintext".into()
}

pub fn supported_languages() -> Vec<&'static str> {
    vec![
        "plaintext",
        "abap",
        "apex",
        "azcli",
        "bat",
        "bicep",
        "cameligo",
        "clojure",
        "coffeescript",
        "c",
        "cpp",
        "csharp",
        "csp",
        "css",
        "cypher",
        "dart",
        "dockerfile",
        "ecl",
        "elixir",
        "flow9",
        "fsharp",
        "freemarker2",
        "go",
        "graphql",
        "handlebars",
        "hcl",
        "html",
        "ini",
        "java",
        "javascript",
        "julia",
        "kotlin",
        "less",
        "lexon",
        "lua",
        "m3",
        "markdown",
        "mdx",
        "mips",
        "msdax",
        "mysql",
        "objective-c",
        "pascal",
        "pascaligo",
        "perl",
        "pgsql",
        "php",
        "pla",
        "postiats",
        "powerquery",
        "powershell",
        "protobuf",
        "pug",
        "python",
        "qsharp",
        "r",
        "razor",
        "redis",
        "redshift",
        "restructuredtext",
        "ruby",
        "rust",
        "sb",
        "scala",
        "scheme",
        "scss",
        "shell",
        "sol",
        "aes",
        "sparql",
        "sql",
        "st",
        "swift",
        "systemverilog",
        "verilog",
        "tcl",
        "twig",
        "typescript",
        "typespec",
        "vb",
        "wgsl",
        "xml",
        "yaml",
        "json",
        "jsonc",
        "toml",
        "vue",
        "svelte",
        "makefile",
        "cmake",
        "ignore",
        "csv",
    ]
}
