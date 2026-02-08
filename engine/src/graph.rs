use std::collections::HashMap;
use std::path::Path;

use anyhow::Result;
use petgraph::graph::{DiGraph, NodeIndex};

use crate::parser::FileAnalysis;

#[derive(Debug, Clone)]
pub struct FileNode {
    pub path: String,
    pub language: String,
    pub size_bytes: u64,
    pub export_count: usize,
}

#[derive(Debug, Clone)]
pub struct ImportEdge {
    pub symbols: Vec<String>,
    pub is_type_only: bool,
}

pub struct RepoGraph {
    pub graph: DiGraph<FileNode, ImportEdge>,
    pub path_to_node: HashMap<String, NodeIndex>,
}

pub fn build_graph(analyses: &[FileAnalysis], _repo_root: &Path) -> Result<RepoGraph> {
    let mut graph = DiGraph::new();
    let mut path_to_node: HashMap<String, NodeIndex> = HashMap::new();

    // First pass: create nodes for all analyzed files
    for analysis in analyses {
        let node = FileNode {
            path: analysis.path.clone(),
            language: analysis.language.clone(),
            size_bytes: analysis.size_bytes,
            export_count: analysis.exports.len(),
        };
        let idx = graph.add_node(node);
        path_to_node.insert(analysis.path.clone(), idx);
    }

    // Second pass: create edges for resolved imports
    for analysis in analyses {
        let source_idx = match path_to_node.get(&analysis.path) {
            Some(idx) => *idx,
            None => continue,
        };

        for import in &analysis.imports {
            if let Some(ref resolved) = import.resolved_path {
                if let Some(&target_idx) = path_to_node.get(resolved) {
                    // Avoid self-edges
                    if source_idx != target_idx {
                        let edge = ImportEdge {
                            symbols: import.symbols.clone(),
                            is_type_only: import.is_type_only,
                        };
                        graph.add_edge(source_idx, target_idx, edge);
                    }
                }
            }
        }
    }

    Ok(RepoGraph {
        graph,
        path_to_node,
    })
}
