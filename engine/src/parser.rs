use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

use anyhow::Result;
use rayon::prelude::*;
use streaming_iterator::StreamingIterator;
use tree_sitter::{Language, Node, Parser, Query, QueryCursor};

use crate::discovery;

#[derive(Debug, Clone)]
pub struct FileAnalysis {
    /// Relative path from repo root
    pub path: String,
    pub language: String,
    pub size_bytes: u64,
    pub imports: Vec<Import>,
    pub exports: Vec<Export>,
}

#[derive(Debug, Clone)]
pub struct Import {
    pub source: String,
    pub resolved_path: Option<String>,
    pub symbols: Vec<String>,
    pub is_type_only: bool,
    pub is_dynamic: bool,
}

#[derive(Debug, Clone)]
pub struct Export {
    pub name: String,
    pub is_type_only: bool,
    pub is_default: bool,
}

/// Parse all files in parallel, extracting imports and exports
pub fn parse_files(
    files: &[PathBuf],
    repo_root: &Path,
    verbose: bool,
    progress_json: bool,
) -> Result<Vec<FileAnalysis>> {
    let parsed_count = AtomicUsize::new(0);
    let total = files.len();

    let results: Vec<Option<FileAnalysis>> = files
        .par_iter()
        .map(|file_path| {
            let result = parse_single_file(file_path, repo_root);

            let count = parsed_count.fetch_add(1, Ordering::Relaxed) + 1;
            if progress_json && count % 50 == 0 {
                eprintln!(
                    r#"{{"stage":"parsing","message":"Parsing files...","parsedFiles":{},"totalFiles":{}}}"#,
                    count, total
                );
            } else if verbose && count % 100 == 0 {
                eprintln!("  Parsed {}/{}", count, total);
            }

            match result {
                Ok(analysis) => Some(analysis),
                Err(e) => {
                    if verbose {
                        eprintln!("  Warning: failed to parse {}: {}", file_path.display(), e);
                    }
                    None
                }
            }
        })
        .collect();

    Ok(results.into_iter().flatten().collect())
}

fn parse_single_file(file_path: &Path, repo_root: &Path) -> Result<FileAnalysis> {
    let source = std::fs::read_to_string(file_path)?;
    let size_bytes = source.len() as u64;

    let lang_name = discovery::detect_language(file_path).unwrap_or("JavaScript");
    let ts_language = get_tree_sitter_language(file_path);

    let mut parser = Parser::new();
    parser.set_language(&ts_language)?;

    let tree = parser
        .parse(&source, None)
        .ok_or_else(|| anyhow::anyhow!("Failed to parse {}", file_path.display()))?;

    let imports = extract_imports(&source, &tree, &ts_language, file_path, repo_root)?;
    let exports = extract_exports(&source, &tree, &ts_language)?;

    let rel_path = file_path
        .strip_prefix(repo_root)
        .unwrap_or(file_path)
        .to_string_lossy()
        .to_string();

    Ok(FileAnalysis {
        path: rel_path,
        language: lang_name.to_string(),
        size_bytes,
        imports,
        exports,
    })
}

fn get_tree_sitter_language(file_path: &Path) -> Language {
    let ext = file_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");

    match ext {
        "ts" | "mts" | "cts" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX.into(),
        _ => tree_sitter_javascript::LANGUAGE.into(),
    }
}

fn extract_imports(
    source: &str,
    tree: &tree_sitter::Tree,
    language: &Language,
    file_path: &Path,
    repo_root: &Path,
) -> Result<Vec<Import>> {
    let mut imports = Vec::new();
    let source_bytes = source.as_bytes();

    // ES module imports: import ... from 'source'
    {
        let import_query =
            Query::new(language, r#"(import_statement source: (string) @source)"#)?;
        let mut cursor = QueryCursor::new();
        let mut matches = cursor.matches(&import_query, tree.root_node(), source_bytes);

        while let Some(m) = matches.next() {
            for capture in m.captures {
                if capture.index != 0 {
                    continue;
                }
                let raw = capture.node.utf8_text(source_bytes)?;
                let source_str = raw.trim_matches(|c: char| c == '\'' || c == '"');

                let import_node = capture.node.parent().unwrap();
                let import_text = import_node.utf8_text(source_bytes)?;
                let is_type_only = import_text.contains("import type");

                let symbols = extract_import_symbols(&import_node, source_bytes);
                let resolved = crate::resolve::resolve_import(source_str, file_path, repo_root)
                    .map(|p| p.to_string_lossy().to_string());

                imports.push(Import {
                    source: source_str.to_string(),
                    resolved_path: resolved,
                    symbols,
                    is_type_only,
                    is_dynamic: false,
                });
            }
        }
    }

    // CommonJS require: require('source')
    {
        let require_query = Query::new(
            language,
            r#"(call_expression function: (identifier) @func arguments: (arguments (string) @source))"#,
        )?;
        let func_idx = require_query.capture_index_for_name("func").unwrap();
        let source_idx = require_query.capture_index_for_name("source").unwrap();

        let mut cursor = QueryCursor::new();
        let mut matches = cursor.matches(&require_query, tree.root_node(), source_bytes);

        while let Some(m) = matches.next() {
            let mut func_text = None;
            let mut source_text = None;

            for capture in m.captures {
                if capture.index == func_idx {
                    func_text = capture.node.utf8_text(source_bytes).ok();
                } else if capture.index == source_idx {
                    source_text = capture.node.utf8_text(source_bytes).ok();
                }
            }

            if let (Some(func), Some(raw)) = (func_text, source_text) {
                if func != "require" {
                    continue;
                }
                let source_str = raw.trim_matches(|c: char| c == '\'' || c == '"');

                let resolved = crate::resolve::resolve_import(source_str, file_path, repo_root)
                    .map(|p| p.to_string_lossy().to_string());

                imports.push(Import {
                    source: source_str.to_string(),
                    resolved_path: resolved,
                    symbols: vec![],
                    is_type_only: false,
                    is_dynamic: false,
                });
            }
        }
    }

    // Dynamic imports: import('source')
    {
        let dynamic_query = Query::new(
            language,
            r#"(call_expression function: (import) arguments: (arguments (string) @source))"#,
        )?;
        let mut cursor = QueryCursor::new();
        let mut matches = cursor.matches(&dynamic_query, tree.root_node(), source_bytes);

        while let Some(m) = matches.next() {
            for capture in m.captures {
                let raw = capture.node.utf8_text(source_bytes)?;
                let source_str = raw.trim_matches(|c: char| c == '\'' || c == '"');

                let resolved = crate::resolve::resolve_import(source_str, file_path, repo_root)
                    .map(|p| p.to_string_lossy().to_string());

                imports.push(Import {
                    source: source_str.to_string(),
                    resolved_path: resolved,
                    symbols: vec![],
                    is_type_only: false,
                    is_dynamic: true,
                });
            }
        }
    }

    // Re-exports: export ... from 'source'
    {
        let reexport_query =
            Query::new(language, r#"(export_statement source: (string) @source)"#)?;
        let mut cursor = QueryCursor::new();
        let mut matches = cursor.matches(&reexport_query, tree.root_node(), source_bytes);

        while let Some(m) = matches.next() {
            for capture in m.captures {
                let raw = capture.node.utf8_text(source_bytes)?;
                let source_str = raw.trim_matches(|c: char| c == '\'' || c == '"');

                let resolved = crate::resolve::resolve_import(source_str, file_path, repo_root)
                    .map(|p| p.to_string_lossy().to_string());

                imports.push(Import {
                    source: source_str.to_string(),
                    resolved_path: resolved,
                    symbols: vec![],
                    is_type_only: false,
                    is_dynamic: false,
                });
            }
        }
    }

    Ok(imports)
}

fn extract_import_symbols(import_node: &tree_sitter::Node, source: &[u8]) -> Vec<String> {
    let mut symbols = Vec::new();

    let mut cursor = import_node.walk();
    for child in import_node.children(&mut cursor) {
        if child.kind() == "import_clause" {
            let mut inner_cursor = child.walk();
            for inner in child.children(&mut inner_cursor) {
                let kind = inner.kind();
                if kind == "identifier" {
                    if let Ok(name) = inner.utf8_text(source) {
                        symbols.push(name.to_string());
                    }
                } else if kind == "named_imports" {
                    let mut spec_cursor = inner.walk();
                    for spec in inner.children(&mut spec_cursor) {
                        if spec.kind() == "import_specifier" {
                            if let Some(name_node) = spec.child_by_field_name("name") {
                                if let Ok(name) = name_node.utf8_text(source) {
                                    symbols.push(name.to_string());
                                }
                            }
                        }
                    }
                } else if kind == "namespace_import" {
                    if let Ok(text) = inner.utf8_text(source) {
                        symbols.push(text.to_string());
                    }
                }
            }
        }
    }

    symbols
}

fn extract_exports(
    source: &str,
    tree: &tree_sitter::Tree,
    language: &Language,
) -> Result<Vec<Export>> {
    let mut exports = Vec::new();
    let source_bytes = source.as_bytes();

    let export_query = Query::new(language, r#"(export_statement) @export"#)?;
    let mut cursor = QueryCursor::new();
    let mut matches = cursor.matches(&export_query, tree.root_node(), source_bytes);

    while let Some(m) = matches.next() {
        for capture in m.captures {
            let node = capture.node;
            let text = node.utf8_text(source_bytes)?;

            let is_default = text.contains("export default");
            let is_type_only = text.contains("export type");

            let mut found_named = false;
            let mut child_cursor = node.walk();
            for child in node.children(&mut child_cursor) {
                let kind = child.kind();
                if kind == "function_declaration" || kind == "class_declaration" {
                    if let Some(name_node) = child.child_by_field_name("name") {
                        if let Ok(name) = name_node.utf8_text(source_bytes) {
                            exports.push(Export {
                                name: name.to_string(),
                                is_type_only,
                                is_default,
                            });
                            found_named = true;
                        }
                    }
                } else if kind == "lexical_declaration" {
                    let mut decl_cursor = child.walk();
                    for decl in child.children(&mut decl_cursor) {
                        if decl.kind() == "variable_declarator" {
                            if let Some(name_node) = decl.child_by_field_name("name") {
                                if let Ok(name) = name_node.utf8_text(source_bytes) {
                                    exports.push(Export {
                                        name: name.to_string(),
                                        is_type_only,
                                        is_default,
                                    });
                                    found_named = true;
                                }
                            }
                        }
                    }
                } else if kind == "type_alias_declaration"
                    || kind == "interface_declaration"
                    || kind == "enum_declaration"
                {
                    if let Some(name_node) = child.child_by_field_name("name") {
                        if let Ok(name) = name_node.utf8_text(source_bytes) {
                            exports.push(Export {
                                name: name.to_string(),
                                is_type_only: true,
                                is_default: false,
                            });
                            found_named = true;
                        }
                    }
                }
            }

            if !found_named && is_default {
                exports.push(Export {
                    name: "default".to_string(),
                    is_type_only,
                    is_default: true,
                });
            }
        }
    }

    Ok(exports)
}
