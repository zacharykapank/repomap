use std::collections::HashMap;
use std::path::Path;

use anyhow::Result;
use petgraph::graph::NodeIndex;
use serde::Serialize;

use crate::cluster::{self, ClusterMap};
use crate::graph::RepoGraph;
use crate::metrics::NodeMetrics;
use crate::parser::FileAnalysis;

/// Color palette for clusters (colorblind-safe)
const CLUSTER_COLORS: &[&str] = &[
    "#4f46e5", // indigo
    "#0891b2", // cyan
    "#059669", // emerald
    "#d97706", // amber
    "#dc2626", // red
    "#7c3aed", // violet
    "#db2777", // pink
    "#65a30d", // lime
    "#0284c7", // sky
    "#ea580c", // orange
    "#4338ca", // deep indigo
    "#0d9488", // teal
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphData {
    pub meta: GraphMeta,
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
    pub clusters: Vec<GraphCluster>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphMeta {
    pub repo: String,
    pub commit: String,
    pub analyzed_at: String,
    pub languages: HashMap<String, usize>,
    pub total_files: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    pub id: String,
    pub label: String,
    pub group: String,
    pub language: String,
    pub size: u64,
    pub complexity: usize,
    pub in_degree: usize,
    pub out_degree: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    #[serde(rename = "type")]
    pub edge_type: String,
    pub symbols: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphCluster {
    pub id: String,
    pub label: String,
    pub color: String,
    pub nodes: Vec<String>,
}

pub fn build_output(
    repo_graph: &RepoGraph,
    clusters: &ClusterMap,
    node_metrics: &HashMap<NodeIndex, NodeMetrics>,
    analyses: &[FileAnalysis],
    repo_root: &Path,
    min_connections: usize,
) -> Result<GraphData> {
    let graph = &repo_graph.graph;

    // Build language counts
    let mut languages: HashMap<String, usize> = HashMap::new();
    for analysis in analyses {
        *languages.entry(analysis.language.clone()).or_insert(0) += 1;
    }

    // Build cluster groupings
    let mut cluster_members: HashMap<usize, Vec<String>> = HashMap::new();
    for (node_idx, cluster_id) in clusters {
        let node = &graph[*node_idx];
        cluster_members
            .entry(*cluster_id)
            .or_default()
            .push(node.path.clone());
    }

    // Build cluster ID to label/name mapping
    let mut cluster_labels: HashMap<usize, String> = HashMap::new();
    for (cluster_id, members) in &cluster_members {
        let label = cluster::cluster_label(members);
        cluster_labels.insert(*cluster_id, label);
    }

    // Build nodes, filtering by min_connections
    let mut nodes = Vec::new();
    let mut included_nodes: std::collections::HashSet<String> = std::collections::HashSet::new();

    for idx in graph.node_indices() {
        let file_node = &graph[idx];
        let metrics = node_metrics.get(&idx);
        let in_degree = metrics.map_or(0, |m| m.in_degree);
        let out_degree = metrics.map_or(0, |m| m.out_degree);

        if min_connections > 0 && (in_degree + out_degree) < min_connections {
            continue;
        }

        let cluster_id = clusters.get(&idx).copied().unwrap_or(0);
        let group = cluster_labels
            .get(&cluster_id)
            .cloned()
            .unwrap_or_else(|| "unknown".to_string());

        let label = Path::new(&file_node.path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| file_node.path.clone());

        nodes.push(GraphNode {
            id: file_node.path.clone(),
            label,
            group,
            language: file_node.language.clone(),
            size: file_node.size_bytes,
            complexity: file_node.export_count,
            in_degree,
            out_degree,
        });

        included_nodes.insert(file_node.path.clone());
    }

    // Build edges (only for included nodes)
    let mut edges = Vec::new();
    for edge_idx in graph.edge_indices() {
        let (source_idx, target_idx) = graph.edge_endpoints(edge_idx).unwrap();
        let source_path = &graph[source_idx].path;
        let target_path = &graph[target_idx].path;

        if included_nodes.contains(source_path) && included_nodes.contains(target_path) {
            let edge = &graph[edge_idx];
            let edge_type = if edge.is_type_only {
                "type".to_string()
            } else {
                "import".to_string()
            };

            edges.push(GraphEdge {
                source: source_path.clone(),
                target: target_path.clone(),
                edge_type,
                symbols: edge.symbols.clone(),
            });
        }
    }

    // Build cluster output
    let mut output_clusters = Vec::new();
    for (cluster_id, members) in &cluster_members {
        let filtered_members: Vec<String> = members
            .iter()
            .filter(|m| included_nodes.contains(*m))
            .cloned()
            .collect();

        if filtered_members.is_empty() {
            continue;
        }

        let label = cluster_labels
            .get(cluster_id)
            .cloned()
            .unwrap_or_else(|| format!("cluster-{}", cluster_id));

        let color_idx = *cluster_id % CLUSTER_COLORS.len();

        output_clusters.push(GraphCluster {
            id: format!("cluster-{}", cluster_id),
            label,
            color: CLUSTER_COLORS[color_idx].to_string(),
            nodes: filtered_members,
        });
    }

    // Sort clusters by size (largest first)
    output_clusters.sort_by(|a, b| b.nodes.len().cmp(&a.nodes.len()));

    // Try to get the git commit hash
    let commit = get_git_commit(repo_root).unwrap_or_else(|| "unknown".to_string());

    let repo_name = repo_root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());

    let meta = GraphMeta {
        repo: repo_name,
        commit,
        analyzed_at: chrono_now(),
        languages,
        total_files: analyses.len(),
    };

    Ok(GraphData {
        meta,
        nodes,
        edges,
        clusters: output_clusters,
    })
}

fn get_git_commit(repo_root: &Path) -> Option<String> {
    let output = std::process::Command::new("git")
        .args(["rev-parse", "HEAD"])
        .current_dir(repo_root)
        .output()
        .ok()?;

    if output.status.success() {
        let hash = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Some(hash[..std::cmp::min(7, hash.len())].to_string())
    } else {
        None
    }
}

fn chrono_now() -> String {
    // Simple ISO 8601 timestamp without external crate
    let output = std::process::Command::new("date")
        .args(["-u", "+%Y-%m-%dT%H:%M:%SZ"])
        .output();

    match output {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => "unknown".to_string(),
    }
}
