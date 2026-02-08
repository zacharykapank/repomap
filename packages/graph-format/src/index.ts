export interface GraphData {
  meta: GraphMeta;
  nodes: GraphNode[];
  edges: GraphEdge[];
  clusters: GraphCluster[];
}

export interface GraphMeta {
  repo: string;
  commit: string;
  analyzedAt: string;
  languages: Record<string, number>;
  totalFiles: number;
}

export interface GraphNode {
  id: string;
  label: string;
  group: string;
  language: string;
  size: number;
  complexity: number;
  inDegree: number;
  outDegree: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: "import" | "reexport" | "dynamic";
  symbols: string[];
}

export interface GraphCluster {
  id: string;
  label: string;
  color: string;
  nodes: string[];
}

export interface AnalysisJob {
  id: string;
  repoUrl: string;
  status: AnalysisStatus;
  progress: AnalysisProgress;
  createdAt: string;
  completedAt?: string;
}

export type AnalysisStatus =
  | "queued"
  | "cloning"
  | "parsing"
  | "building"
  | "clustering"
  | "complete"
  | "error";

export interface AnalysisProgress {
  stage: AnalysisStatus;
  totalFiles?: number;
  parsedFiles?: number;
  message?: string;
}

export interface AnalyzeRequest {
  repoUrl: string;
}

export interface AnalyzeResponse {
  jobId: string;
}

export interface SnapshotData {
  id: string;
  graph: GraphData;
  createdAt: string;
}
