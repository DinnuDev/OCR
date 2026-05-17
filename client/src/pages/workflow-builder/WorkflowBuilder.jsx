import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
dayjs.extend(relativeTime);
import ReactFlow, {
  addEdge,
  Background,
  Controls,
  MiniMap,
  useEdgesState,
  useNodesState,
  MarkerType,
  Handle,
  Position,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  ApartmentOutlined,
  AppstoreOutlined,
  CaretRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CodeOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  LockOutlined,
  UnlockOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  RestOutlined,
  SaveOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  UnorderedListOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import {
  createWorkflow,
  deleteWorkflow,
  executeWorkflow,
  getDocuments,
  getOCR,
  getWorkflow,
  getWorkflowExecutions,
  getWorkflows,
  getRules,
  postProcessDocument,
  seedFannieMaeWorkflow,
  seedFreddieMacWorkflow,
  seedResumeWorkflow,
  updateWorkflow,
} from "../../services/documentService";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { WORKFLOWS } from "../../constants/labels.js";
import "./WorkflowBuilder.css";
import NodeDrawer from "./NodeDrawer";
import WorkflowFormModal from "./WorkflowFormModal";

const { Title, Text } = Typography;
const { Option } = Select;
const { TabPane } = Tabs;

const GSE_NAMES = {
  freddie: "Freddie Mac Underwriting Pipeline",
  fannie:  "Fannie Mae Underwriting Pipeline",
};
const GSE_SET = new Set(Object.values(GSE_NAMES));
const isGse   = (wf) => Boolean(wf && GSE_SET.has(wf.name));

const RESUME_WF_NAME = "Resume Evaluation Pipeline";

const GSE_META = {
  [GSE_NAMES.freddie]: { code: "FHLMC", color: "#c0392b", label: "Freddie Mac", sub: "Home Possible \u00b7 LPA" },
  [GSE_NAMES.fannie]:  { code: "FNMA",  color: "#1565c0", label: "Fannie Mae",  sub: "HomeReady \u00b7 DU" },
};

const NODE_TYPES_META = {
  rule:          { label: WORKFLOWS.NODE_TYPES.RULE,     color: "#1677ff", icon: <ThunderboltOutlined /> },
  rule_set:      { label: WORKFLOWS.NODE_TYPES.RULE_SET, color: "#0891b2", icon: <UnorderedListOutlined /> },
  decision:      { label: WORKFLOWS.NODE_TYPES.DECISION, color: "#722ed1", icon: <ApartmentOutlined /> },
  action:        { label: WORKFLOWS.NODE_TYPES.ACTION,   color: "#52c41a", icon: <CaretRightOutlined /> },
  human:         { label: WORKFLOWS.NODE_TYPES.HUMAN,    color: "#fa8c16", icon: <ClockCircleOutlined /> },
  end:           { label: WORKFLOWS.NODE_TYPES.END,      color: "#ff4d4f", icon: <CheckCircleOutlined /> },
  doc_type_eval: { label: WORKFLOWS.NODE_TYPES.DOC_EVAL, color: "#0958d9", icon: <ExclamationCircleOutlined /> },
  branch:        { label: "Conditional Branch",          color: "#13c2c2", icon: <ApartmentOutlined /> },
};

const DECISION_CONFIG = {
  approved:              { color: "#52c41a", bg: "#f6ffed", border: "#b7eb8f", label: WORKFLOWS.DECISIONS.APPROVED },
  approved_after_review: { color: "#52c41a", bg: "#f6ffed", border: "#b7eb8f", label: WORKFLOWS.DECISIONS.APPROVED_UW },
  declined:              { color: "#ff4d4f", bg: "#fff1f0", border: "#ffccc7", label: WORKFLOWS.DECISIONS.DECLINED },
  declined_after_review: { color: "#ff4d4f", bg: "#fff1f0", border: "#ffccc7", label: WORKFLOWS.DECISIONS.DECLINED_UW },
  manual_review:         { color: "#fa8c16", bg: "#fff7e6", border: "#ffd591", label: WORKFLOWS.DECISIONS.MANUAL_REVIEW },
  flag:                  { color: "#faad14", bg: "#fffbe6", border: "#ffe58f", label: WORKFLOWS.DECISIONS.FLAGGED },
  pending:               { color: "#1677ff", bg: "#e6f4ff", border: "#91caff", label: WORKFLOWS.DECISIONS.PENDING_UW },
};

const RULE_DECISION_COLOR = {
  reject: "red", manual_review: "orange", flag: "gold", approve: "green", no_match: "default",
};

const EVAL_MODES = [
  { label: WORKFLOWS.EVAL_MODES.FIRST_MATCH, value: "FIRST_MATCH" },
  { label: WORKFLOWS.EVAL_MODES.ALL_MATCH,   value: "ALL_MATCH" },
];

const CONFLICT_STRATEGIES = [
  { label: WORKFLOWS.CONFLICT_STRATEGIES.PRIORITY.LABEL,        value: "PRIORITY_BASED",     description: WORKFLOWS.CONFLICT_STRATEGIES.PRIORITY.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.ACTION_WEIGHTED.LABEL, value: "ACTION_WEIGHTED",    description: WORKFLOWS.CONFLICT_STRATEGIES.ACTION_WEIGHTED.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.MOST_SPECIFIC.LABEL,   value: "MOST_SPECIFIC_RULE", description: WORKFLOWS.CONFLICT_STRATEGIES.MOST_SPECIFIC.DESC },
  { label: WORKFLOWS.CONFLICT_STRATEGIES.COMBINE.LABEL,         value: "COMBINE_ACTIONS",    description: WORKFLOWS.CONFLICT_STRATEGIES.COMBINE.DESC },
];

const RULE_SET_OUTCOMES = ["approve", "reject", "manual_review", "flag", "no_match"];

const WORKFLOW_TEMPLATES = [
  {
    key: "acord_cert",
    name: "ACORD Certificate Intake",
    description: "Classify → extract → validate insurance certificate fields.",
    tags: ["insurance", "classification"],
    definition: {
      nodes: [
        { id: "n1", type: "action", label: "Normalize Text",    position: { x: 60,  y: 60  }, action: { type: "normalize" } },
        { id: "n2", type: "action", label: "Classify Document", position: { x: 60,  y: 220 }, action: { type: "classify_all" } },
        { id: "n3", type: "branch", label: "Is ACORD?",         position: { x: 60,  y: 380 }, field: "identified_types", operator: "contains", value: "acord_certificate" },
        { id: "n4", type: "human",  label: "Manual Review",     position: { x: 300, y: 380 } },
        { id: "n5", type: "end",    label: "Complete",          position: { x: 60,  y: 540 }, result: "approved" },
        { id: "n6", type: "end",    label: "Unrecognized",      position: { x: 300, y: 540 }, result: "manual_review" },
      ],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3" },
        { from: "n3", to: "n5", condition: "true" },
        { from: "n3", to: "n4", condition: "false" },
        { from: "n4", to: "n6" },
      ],
    },
  },
  {
    key: "loss_run",
    name: "Loss Run Review",
    description: "Evaluate loss-run documents against underwriting rules.",
    tags: ["underwriting", "rules"],
    definition: {
      nodes: [
        { id: "n1", type: "action",        label: "Normalize",        position: { x: 60,  y: 60  }, action: { type: "normalize" } },
        { id: "n2", type: "doc_type_eval", label: "Evaluate Rules",   position: { x: 60,  y: 220 }, document_type: "loss_run" },
        { id: "n3", type: "end",           label: "Approved",         position: { x: 60,  y: 380 }, result: "approved" },
        { id: "n4", type: "end",           label: "Manual Review",    position: { x: 280, y: 380 }, result: "manual_review" },
        { id: "n5", type: "end",           label: "Declined",         position: { x: 500, y: 380 }, result: "declined" },
      ],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3", condition: "approve" },
        { from: "n2", to: "n4", condition: "manual_review" },
        { from: "n2", to: "n5", condition: "reject" },
      ],
    },
  },
  {
    key: "policy_renewal",
    name: "Policy Renewal Processing",
    description: "Multi-step renewal: normalize, classify, human review gate, decision.",
    tags: ["renewal", "human-in-loop"],
    definition: {
      nodes: [
        { id: "n1", type: "action", label: "Normalize",         position: { x: 60,  y: 60  }, action: { type: "normalize" } },
        { id: "n2", type: "action", label: "Classify",          position: { x: 60,  y: 220 }, action: { type: "classify_all" } },
        { id: "n3", type: "human",  label: "Underwriter Check", position: { x: 60,  y: 380 } },
        { id: "n4", type: "end",    label: "Renewed",           position: { x: 60,  y: 540 }, result: "approved" },
      ],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3" },
        { from: "n3", to: "n4" },
      ],
    },
  },
  {
    key: "doc_classify",
    name: "Document Classification Only",
    description: "Fast-path: normalize text then classify document type.",
    tags: ["classification", "simple"],
    definition: {
      nodes: [
        { id: "n1", type: "action", label: "Normalize", position: { x: 60, y: 60  }, action: { type: "normalize" } },
        { id: "n2", type: "action", label: "Classify",  position: { x: 60, y: 220 }, action: { type: "classify_all" } },
        { id: "n3", type: "end",    label: "Done",      position: { x: 60, y: 380 }, result: "done" },
      ],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3" },
      ],
    },
  },
];

/** Derive a short display code from a workflow name (max 4 chars, uppercase). */
const wfInitials = (name = "") => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "WF";
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words.map((w) => w[0]).join("").slice(0, 4).toUpperCase();
};

/** Find the start node automatically - it's the node with no incoming edges. */
const findStartNode = (definition) => {
  const { nodes = [], edges = [] } = definition;
  if (nodes.length === 0) return "";
  
  // Build set of all nodes that have incoming edges
  const nodesWithIncoming = new Set(edges.map((e) => e.to));
  
  // Find the first node with no incoming edges
  const startNode = nodes.find((n) => !nodesWithIncoming.has(n.id));
  return startNode?.id || "";
};

const WF_BADGE_PALETTE = [
  "#597ef7", "#36cfc9", "#73d13d", "#ff7a45", "#ffa940",
  "#9254de", "#f759ab", "#40a9ff", "#bae637", "#ff4d4f",
];
const wfBadgeColor = (name = "") => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return WF_BADGE_PALETTE[h % WF_BADGE_PALETTE.length];
};

const DEFAULT_CONDITION = { all: [{ field: "", operator: "equals", value: "" }] };

function UnderwritingResultDisplay({ result }) {
  const isUW = result.trace?.some((t) => t.type === "doc_type_eval");

  if (!isUW) {
    return (
      <>
        <div className="wfb-exec-status">
          <CheckCircleOutlined className="u-c-52c41a" />
          <Text strong> {result.status || "completed"}</Text>
          {result.final_result && <Tag color="blue" className="u-ml-8">{result.final_result}</Tag>}
        </div>
        <pre className="wfb-exec-trace">{JSON.stringify(result.trace, null, 2)}</pre>
      </>
    );
  }

  const finalResult = result.final_result || "pending";
  const cfg = DECISION_CONFIG[finalResult] || { color: "#666", bg: "#fafafa", border: "#d9d9d9", label: finalResult.toUpperCase() };
  const docEntries = (result.trace || []).filter((t) => t.type === "doc_type_eval");

  return (
    <div className="wfb-uw-result">
      <div className="wfb-uw-verdict" style={{ background: cfg.bg, border: `2px solid ${cfg.border}` }}>
        <div className="wfb-uw-verdict-label">Underwriting Decision</div>
        <div className="wfb-uw-verdict-value" style={{ color: cfg.color }}>{cfg.label}</div>
      </div>

      <div className="wfb-uw-docs-label">Document Evaluation</div>
      {docEntries.map((entry, i) => {
        const dcfg = DECISION_CONFIG[entry.result] || { color: "#666", bg: "#fafafa", border: "#d9d9d9", label: (entry.result || "?").toUpperCase() };
        const ruleDecisions = entry.rule_decisions || {};
        const matchedRules = entry.matched_rules || [];
        return (
          <div key={i} className="wfb-uw-doc-row" style={{ borderLeft: `4px solid ${dcfg.color}` }}>
            <div className="wfb-uw-doc-header">
              <span className="wfb-uw-doc-type">{entry.document_type || entry.node}</span>
              <span className="wfb-uw-doc-label">{entry.node}</span>
              <Tag color={dcfg.color} className="u-ml-auto">{dcfg.label}</Tag>
            </div>
            <div className="wfb-uw-doc-meta">{entry.rules_evaluated || 0} rules evaluated  {matchedRules.length} matched</div>
            {matchedRules.length > 0 && (
              <div className="wfb-uw-rules-list">
                {matchedRules.map((ruleName, ri) => (
                  <div key={ri} className="wfb-uw-rule-item">
                    <Tag color={RULE_DECISION_COLOR[ruleDecisions[ruleName]] || "default"} className="u-fs-10">
                      {ruleDecisions[ruleName] || "?"}
                    </Tag>
                    <span className="wfb-uw-rule-name">{ruleName}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div className="wfb-uw-trace-toggle">
        <Button size="small" type="link" onClick={() => Modal.info({
          title: "Full Execution Trace",
          width: 700,
          content: <pre className="u-ui-113">{JSON.stringify(result.trace, null, 2)}</pre>,
        })}>
          View full trace
        </Button>
      </div>
    </div>
  );
}

function NodeCard({ data }) {
  const meta    = NODE_TYPES_META[data.nodeType] || NODE_TYPES_META.action;
  const execCls = data.execStatus === "traversed" ? " wfb-node-exec-traversed" : "";
  return (
    <div
      className={`wfb-node wfb-node-${data.nodeType}${data.isStart ? " wfb-node-start" : ""}${execCls}`}
      onClick={() => data.onEdit?.(data.nodeId)}
    >
      <Handle type="target" position={Position.Top} />
      <div className="wfb-node-header" style={{ background: meta.color }}>
        {meta.icon}
        <span>{meta.label}</span>
        {data.isStart && <Tag className="wfb-start-tag">START</Tag>}
        {data.execStatus === "traversed" && (
          <Tooltip title="Traversed in last run">
            <span className="wfb-node-exec-dot" />
          </Tooltip>
        )}
      </div>
      <div className="wfb-node-body">
        <div className="wfb-node-label">{data.label || data.nodeId}</div>
        {data.subtitle && <div className="wfb-node-sub">{data.subtitle}</div>}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const CUSTOM_NODE_TYPES = { workflowNode: NodeCard };

function buildReactFlowData(definition, rules, onEdit) {
  const { nodes = [], edges = [] } = definition;
  const ruleMap = Object.fromEntries((rules || []).map((r) => [r.id, r.name]));
  
  // Auto-detect start node
  const startNode = findStartNode(definition);

  const rfNodes = nodes.map((n, i) => {
    let subtitle = "";
    if (n.type === "rule" && n.rule_id)             subtitle = ruleMap[n.rule_id] || n.rule_id;
    if (n.type === "rule_set" && n.rule_ids?.length) subtitle = `${n.rule_ids.length} rule${n.rule_ids.length !== 1 ? "s" : ""}  ${(n.eval_mode || "FIRST_MATCH").replace("_", " ").toLowerCase()}`;
    if (n.type === "end" && n.result)               subtitle = `Result: ${n.result}`;
    if (n.type === "action" && n.action?.type)      subtitle = n.action.type;
    if (n.type === "doc_type_eval" && n.document_type) subtitle = n.document_type;
    if (n.type === "branch" && n.field)              subtitle = `${n.field} ${n.operator || "="} ${n.value ?? ""}`;

    const col = i % 3;
    const row = Math.floor(i / 3);
    return {
      id: n.id,
      type: "workflowNode",
      position: n.position || { x: 60 + col * 220, y: 60 + row * 160 },
      data: { nodeId: n.id, nodeType: n.type, label: n.label || n.id, subtitle, isStart: n.id === startNode, onEdit },
    };
  });

  const rfEdges = edges.map((e, i) => ({
    id: `e-${i}`,
    source: e.from,
    target: e.to,
    label: e.condition != null ? String(e.condition) : "",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { strokeWidth: 2 },
    labelStyle: { fontSize: 11 },
    animated: false,
  }));

  return { rfNodes, rfEdges };
}

function definitionFromFlow(rfNodes, rfEdges, originalDef) {
  const origNodeMap = Object.fromEntries((originalDef?.nodes || []).map((n) => [n.id, n]));
  const nodes = rfNodes.map((n) => ({
    ...(origNodeMap[n.id] || {}),
    id: n.id,
    position: n.position,
    label: n.data.label,
    type: n.data.nodeType,
  }));
  const edges = rfEdges.map((e) => ({
    from: e.source,
    to: e.target,
    condition: e.label !== "" && e.label !== undefined ? e.label : undefined,
  }));
  
  // Auto-detect start node from the edges
  const definition = { nodes, edges };
  const startNode = findStartNode(definition);
  
  return { start_node: startNode, nodes, edges };
}

function definitionToXml(def, name = "") {
  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const nodes = (def.nodes || []).map((n) => {
    const kids = [];
    if (n.condition) kids.push(`\n      <condition><![CDATA[${JSON.stringify(n.condition)}]]></condition>`);
    if (n.action)    kids.push(`\n      <action type="${esc(n.action.type)}"${n.action.field ? ` field="${esc(n.action.field)}"` : ""}${n.action.value != null ? ` value="${esc(n.action.value)}"` : ""} />`);
    if (n.rule_ids?.length) kids.push(`\n      <rule_ids>${n.rule_ids.map((id) => `<id>${esc(id)}</id>`).join("")}</rule_ids>`);
    const inner = kids.length ? kids.join("") + "\n    " : "";
    const ruleSetAttrs = n.type === "rule_set" ? `${n.eval_mode ? ` eval_mode="${esc(n.eval_mode)}"` : ""}`+`${n.conflict_strategy ? ` conflict_strategy="${esc(n.conflict_strategy)}"` : ""}` : "";
    return `    <node id="${esc(n.id)}" type="${esc(n.type)}" label="${esc(n.label || n.id)}"${n.rule_id ? ` rule_id="${esc(n.rule_id)}"` : ""}${n.result ? ` result="${esc(n.result)}"` : ""}${ruleSetAttrs}>${inner ? inner : ""}</node>`;
  }).join("\n");
  const edges = (def.edges || []).map((e) =>
    `    <edge from="${esc(e.from)}" to="${esc(e.to)}"${e.condition != null ? ` condition="${esc(e.condition)}"` : ""} />`
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<workflow name="${esc(name)}" start_node="${esc(def.start_node || "")}">\n  <nodes>\n${nodes || "  "}\n  </nodes>\n  <edges>\n${edges || "  "}\n  </edges>\n</workflow>`;
}

function xmlToDefinition(xmlStr) {
  const doc = new DOMParser().parseFromString(xmlStr, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid XML");
  const root = doc.documentElement;
  const nodes = Array.from(root.querySelectorAll("nodes > node")).map((el) => {
    const n = {
      id:    el.getAttribute("id")    || "",
      type:  el.getAttribute("type")  || "rule",
      label: el.getAttribute("label") || el.getAttribute("id") || "",
    };
    const rId = el.getAttribute("rule_id"); if (rId) n.rule_id = rId;
    const res = el.getAttribute("result");  if (res)  n.result  = res;
    const em  = el.getAttribute("eval_mode");         if (em)  n.eval_mode         = em;
    const cs  = el.getAttribute("conflict_strategy"); if (cs)  n.conflict_strategy = cs;
    const condEl = el.querySelector("condition");
    if (condEl) { try { n.condition = JSON.parse(condEl.textContent); } catch { /* invalid JSON ” skip condition */ } }
    const actEl  = el.querySelector("action");
    if (actEl) {
      n.action = { type: actEl.getAttribute("type") || "log" };
      const f = actEl.getAttribute("field"); if (f) n.action.field = f;
      const v = actEl.getAttribute("value"); if (v != null) n.action.value = v;
    }
    const ridsEl = el.querySelector("rule_ids");
    if (ridsEl) n.rule_ids = Array.from(ridsEl.querySelectorAll("id")).map((e) => e.textContent).filter(Boolean);
    return n;
  });
  const edges = Array.from(root.querySelectorAll("edges > edge")).map((el) => {
    const e = { from: el.getAttribute("from") || "", to: el.getAttribute("to") || "" };
    const c = el.getAttribute("condition"); if (c != null) e.condition = c;
    return e;
  });
  return { start_node: root.getAttribute("start_node") || "", nodes, edges };
}

/** Parse an execution trace into sets of traversed node IDs and edge keys ("from?to"). */
function parseExecHighlights(trace) {
  const nodes = new Set();
  const edges = new Set();
  if (!Array.isArray(trace)) return { nodes, edges };
  const seq = trace.map((t) => t.node).filter(Boolean);
  seq.forEach((n) => nodes.add(n));
  for (let i = 1; i < seq.length; i++) edges.add(`${seq[i - 1]}?${seq[i]}`);
  return { nodes, edges };
}

export default function WorkflowBuilder() {
  const { user } = useAuth();
  const [workflows, setWorkflows]     = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [seedingGse, setSeedingGse]   = useState(false);
  const [activeWf, setActiveWf]       = useState(null);
  const [rules, setRules]             = useState([]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState([]);

  const [drawerOpen, setDrawerOpen]   = useState(false);
  const [editingNode, setEditingNode] = useState(null);
  const [nodeForm]                    = Form.useForm();

  const [wfFormOpen, setWfFormOpen]   = useState(false);
  const [editingWf, setEditingWf]     = useState(null);
  const [wfForm]                      = Form.useForm();

  const [executions, setExecutions]     = useState([]);
  const [loadingExec, setLoadingExec]   = useState(false);
  const [activeTab, setActiveTab]       = useState("canvas");

  const [deletedWorkflows, setDeletedWorkflows] = useState([]);
  const [binOpen, setBinOpen]                   = useState(false);
  const [sidebarOpen, setSidebarOpen]           = useState(true);
  const [wfViewMode, setWfViewMode]             = useState(false); // view-only toggle for custom workflows
  const [lockedWorkflows, setLockedWorkflows]   = useState(new Set());
  const [templatesOpen, setTemplatesOpen]       = useState(false);

  const [nodeDrawerReadonly, setNodeDrawerReadonly] = useState(false);
  const [testInput, setTestInput]                   = useState("{\n  \n}");
  const [testResult, setTestResult]                 = useState(null);
  const [testRunning, setTestRunning]               = useState(false);

  const nodeIdCounter  = useRef(1);
  const importInputRef = useRef(null);

  // Execution highlighting
  const [execHighlight, setExecHighlight] = useState({ nodes: new Set(), edges: new Set() });

  // Document-based execution
  const [execMode, setExecMode]           = useState("json"); // "json" | "document"
  const [execDocs, setExecDocs]           = useState([]);
  const [execDocsLoading, setExecDocsLoading] = useState(false);
  const [execDocId, setExecDocId]         = useState(null);
  const [execDocLoading, setExecDocLoading]   = useState(false);

  const gseWorkflows    = workflows.filter((w) => GSE_SET.has(w.name));
  const customWorkflows = workflows.filter((w) => !GSE_SET.has(w.name));

  useEffect(() => {
    loadWorkflows();
    loadRules();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadWorkflows = async () => {
    setLoadingList(true);
    try {
      const data = await getWorkflows();
      setWorkflows(data);
      // Restore persisted lock state from definition._meta.locked
      const locked = new Set(
        data.filter((w) => w.definition?._meta?.locked).map((w) => w.id)
      );
      setLockedWorkflows(locked);
      await ensureGsePipelines(new Set(data.map((w) => w.name)));
    } catch {
      message.error("Failed to load workflows");
    } finally {
      setLoadingList(false);
    }
  };

  const ensureGsePipelines = async (existingNames) => {
    const seeders = [];
    if (!existingNames.has(GSE_NAMES.freddie)) seeders.push(seedFreddieMacWorkflow);
    if (!existingNames.has(GSE_NAMES.fannie))  seeders.push(seedFannieMaeWorkflow);
    if (!existingNames.has(RESUME_WF_NAME))    seeders.push(seedResumeWorkflow);
    if (!seeders.length) return;
    setSeedingGse(true);
    try {
      const results = await Promise.all(seeders.map((fn) => fn()));
      const fresh = results.filter((r) => r.created).map((r) => r.workflow);
      if (fresh.length) setWorkflows((prev) => [...fresh, ...prev]);
    } catch { /* seeding failures are non-fatal */
    } finally {
      setSeedingGse(false);
    }
  };

  const loadRules = async () => {
    try {
      const data = await getRules();
      setRules(Array.isArray(data) ? data : (data.rules || []));
    } catch {
      setRules([]);
    }
  };

  const openWorkflow = async (wfId) => {
    try {
      const wf = await getWorkflow(wfId);
      setActiveWf(wf);
      const { rfNodes: n, rfEdges: e } = buildReactFlowData(
        wf.definition || {},
        rules,
        openNodeEditor,
      );
      setRfNodes(n);
      setRfEdges(e);
      setExecutions([]);
      setActiveTab("canvas");
      // Reset execution state for the new workflow
      setExecHighlight({ nodes: new Set(), edges: new Set() });
      setTestResult(null);
      setExecDocId(null);
      // Restore persisted lock state for this workflow
      setWfViewMode(wf.definition?._meta?.locked === true);
    } catch {
      message.error("Failed to load workflow");
    }
  };

  const openNodeEditor = useCallback((nodeId) => {
    if (!activeWf) return;
    const readonly = isGse(activeWf) || wfViewMode;
    const nodeData = (activeWf.definition?.nodes || []).find((n) => n.id === nodeId);
    if (!nodeData) return;
    setEditingNode({ ...nodeData });
    setNodeDrawerReadonly(readonly);
    nodeForm.setFieldsValue({
      label:             nodeData.label || nodeData.id,
      nodeType:          nodeData.type,
      rule_id:           nodeData.rule_id,
      result:            nodeData.result,
      action_type:       nodeData.action?.type || "log",
      action_field:      nodeData.action?.field,
      action_value:      nodeData.action?.value != null ? String(nodeData.action.value) : "",
      condition:         nodeData.condition
        ? JSON.stringify(nodeData.condition, null, 2)
        : JSON.stringify(DEFAULT_CONDITION, null, 2),
      rule_ids:          nodeData.rule_ids || [],
      eval_mode:         nodeData.eval_mode || "FIRST_MATCH",
      conflict_strategy: nodeData.conflict_strategy || "PRIORITY_BASED",
      branch_field:      nodeData.field    || "",
      branch_operator:   nodeData.operator || "equals",
      branch_value:      nodeData.value != null ? String(nodeData.value) : "",
    });
    setDrawerOpen(true);
  }, [activeWf, nodeForm, wfViewMode]);

  useEffect(() => {
    if (!activeWf) return;
    const { rfNodes: n, rfEdges: e } = buildReactFlowData(
      activeWf.definition || {},
      rules,
      openNodeEditor,
    );
    setRfNodes(n);
    setRfEdges(e);
  }, [activeWf, rules, openNodeEditor, setRfNodes, setRfEdges]);

  const saveNodeEdit = () => {
    nodeForm.validateFields().then((vals) => {
      const updated = { ...editingNode, type: vals.nodeType, label: vals.label };
      if (vals.nodeType === "rule")     updated.rule_id = vals.rule_id;
      if (vals.nodeType === "end")      updated.result = vals.result;
      if (vals.nodeType === "decision") {
        try { updated.condition = JSON.parse(vals.condition); }
        catch { message.error("Invalid JSON in condition"); return; }
      }
      if (vals.nodeType === "action") {
        updated.action = { type: vals.action_type };
        if (vals.action_type === "set_field") {
          updated.action.field = vals.action_field;
          updated.action.value = vals.action_value;
        }
      }
      if (vals.nodeType === "rule_set") {
        updated.rule_ids          = vals.rule_ids || [];
        updated.eval_mode         = vals.eval_mode || "FIRST_MATCH";
        updated.conflict_strategy = vals.conflict_strategy || "PRIORITY_BASED";
      }
      if (vals.nodeType === "branch") {
        updated.field    = vals.branch_field;
        updated.operator = vals.branch_operator || "equals";
        updated.value    = vals.branch_value;
      }
      const nodes = (activeWf.definition?.nodes || []).map((n) => n.id === updated.id ? updated : n);
      setActiveWf((prev) => ({ ...prev, definition: { ...prev.definition, nodes } }));
      setDrawerOpen(false);
    });
  };

  const addNode = (type) => {
    if (isGse(activeWf) || wfViewMode) return;
    const id = `node_${nodeIdCounter.current++}`;
    const newNode = {
      id, type,
      label: `${NODE_TYPES_META[type]?.label} ${id}`,
      ...(type === "end"      ? { result: "approved" }                                                                                           : {}),
      ...(type === "decision" ? { condition: DEFAULT_CONDITION }                                                                               : {}),
      ...(type === "action"   ? { action: { type: "log" } }                                                                                  : {}),
      ...(type === "rule_set" ? { rule_ids: [], eval_mode: "FIRST_MATCH", conflict_strategy: "PRIORITY_BASED" }                              : {}),
      ...(type === "branch"   ? { field: "", operator: "equals", value: "" }                                                                 : {}),
      position: { x: 80 + Math.random() * 300, y: 80 + Math.random() * 200 },
    };
    setActiveWf((prev) => ({
      ...prev,
      definition: { ...prev.definition, nodes: [...(prev.definition?.nodes || []), newNode] },
    }));
  };

  const removeNode = (nodeId) => {
    if (isGse(activeWf) || wfViewMode) return;
    setActiveWf((prev) => ({
      ...prev,
      definition: {
        ...prev.definition,
        nodes: (prev.definition?.nodes || []).filter((n) => n.id !== nodeId),
        edges: (prev.definition?.edges || []).filter((e) => e.from !== nodeId && e.to !== nodeId),
      },
    }));
  };

  const onConnect = useCallback((params) => {
    const label = window.prompt("Edge condition (leave blank for unconditional):", "") ?? "";
    const edge = { ...params, label, markerEnd: { type: MarkerType.ArrowClosed }, style: { strokeWidth: 2 } };
    setRfEdges((eds) => addEdge(edge, eds));
    const newEdge = { from: params.source, to: params.target };
    if (label) newEdge.condition = label;
    setActiveWf((prev) => ({
      ...prev,
      definition: { ...prev.definition, edges: [...(prev.definition?.edges || []), newEdge] },
    }));
  }, [setRfEdges]);

  const onNodeDragStop = useCallback((_, node) => {
    setActiveWf((prev) => ({
      ...prev,
      definition: {
        ...prev.definition,
        nodes: (prev.definition?.nodes || []).map((n) => n.id === node.id ? { ...n, position: node.position } : n),
      },
    }));
  }, []);

  const saveWorkflow = async () => {
    if (!activeWf || isGse(activeWf) || wfViewMode) return;
    const def = definitionFromFlow(rfNodes, rfEdges, activeWf.definition);
    try {
      if (activeWf.id && !activeWf._new) {
        const updated = await updateWorkflow(activeWf.id, {
          name:          activeWf.name,
          document_type: activeWf.document_type,
          definition:    def,
          is_active:     activeWf.is_active,
        });
        setActiveWf(updated);
        setWorkflows((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
        message.success("Workflow saved");
      }
    } catch (err) {
      message.error(err.message);
    }
  };

  const useFromTemplate = async (template) => {
    setTemplatesOpen(false);
    const name = template.name;
    try {
      const normCode = name.toUpperCase().replace(/[^A-Z0-9]/g, "_").slice(0, 10);
      const created = await createWorkflow({
        name,
        document_type: "",
        is_active: true,
        definition: {
          _meta:      { code: normCode },
          start_node: template.definition.nodes[0]?.id || "",
          nodes:      template.definition.nodes,
          edges:      template.definition.edges,
        },
      }, token);
      setWorkflows((prev) => [created, ...prev]);
      setActiveWf(created);
      message.success(`Workflow "${name}" created from template.`);
    } catch (err) {
      message.error(`Failed to create workflow: ${err.message}`);
    }
  };

  const openCreateForm = () => {
    setEditingWf(null);
    wfForm.resetFields();
    setWfFormOpen(true);
  };

  const openEditForm = (wf) => {
    setEditingWf(wf);
    wfForm.setFieldsValue({
      name: wf.name,
      document_type: wf.document_type,
      is_active: wf.is_active,
      code: wf.definition?._meta?.code || "",
    });
    setWfFormOpen(true);
  };

  const toggleWfLock = async (wfId, e) => {
    e.stopPropagation();
    const wf = workflows.find((w) => w.id === wfId);
    if (!wf) return;
    const nextLocked = !lockedWorkflows.has(wfId);
    // Optimistic UI update
    setLockedWorkflows((prev) => {
      const next = new Set(prev);
      if (next.has(wfId)) next.delete(wfId); else next.add(wfId);
      return next;
    });
    if (activeWf?.id === wfId) setWfViewMode(nextLocked);
    // Persist in DB via definition._meta.locked
    try {
      const updated = await updateWorkflow(wfId, {
        definition: {
          ...(wf.definition || {}),
          _meta: { ...(wf.definition?._meta || {}), locked: nextLocked },
        },
      });
      setWorkflows((prev) => prev.map((w) => (w.id === wfId ? updated : w)));
      if (activeWf?.id === wfId) setActiveWf(updated);
    } catch {
      // Rollback optimistic update on failure
      setLockedWorkflows((prev) => {
        const next = new Set(prev);
        if (nextLocked) next.delete(wfId); else next.add(wfId);
        return next;
      });
      if (activeWf?.id === wfId) setWfViewMode(!nextLocked);
      message.error("Failed to save lock state");
    }
  };

  const submitWfForm = () => {
    wfForm.validateFields().then(async (vals) => {
      const { code, ...wfVals } = vals;
      const normCode = (code || "").trim().toUpperCase().slice(0, 5);
      try {
        if (editingWf) {
          const updated = await updateWorkflow(editingWf.id, {
            ...wfVals,
            definition: {
              ...(editingWf.definition || {}),
              _meta: { ...(editingWf.definition?._meta || {}), code: normCode },
            },
          });
          setWorkflows((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
          if (activeWf?.id === updated.id) setActiveWf(updated);
          message.success("Workflow updated");
        } else {
          const created = await createWorkflow({
            ...wfVals,
            definition: { _meta: { code: normCode }, start_node: "", nodes: [], edges: [] },
          });
          setWorkflows((prev) => [...prev, created]);
          setActiveWf(created);
          setRfNodes([]);
          setRfEdges([]);
          message.success("Workflow created  add nodes on the canvas");
        }
        setWfFormOpen(false);
      } catch (err) {
        message.error(err.message);
      }
    });
  };

  const handleDelete = async (wfId) => {
    const wf = workflows.find((w) => w.id === wfId);
    try {
      await deleteWorkflow(wfId);
      setWorkflows((prev) => prev.filter((w) => w.id !== wfId));
      if (wf) setDeletedWorkflows((prev) => [{ ...wf, deletedAt: new Date().toISOString() }, ...prev]);
      if (activeWf?.id === wfId) { setActiveWf(null); setRfNodes([]); setRfEdges([]); }
      message.success("Moved to recycle bin");
    } catch (err) {
      message.error(err.message);
    }
  };

  const restoreWorkflow = async (wf) => {
    try {
      const { deletedAt: _d, ...wfData } = wf;
      const created = await createWorkflow({
        name:          wfData.name,
        document_type: wfData.document_type,
        definition:    wfData.definition || { start_node: "", nodes: [], edges: [] },
        is_active:     false,
      });
      setWorkflows((prev) => [...prev, created]);
      setDeletedWorkflows((prev) => prev.filter((w) => w.id !== wf.id));
      message.success(`"${wf.name}" restored`);
    } catch (err) {
      message.error("Restore failed: " + err.message);
    }
  };

  const emptyBin = () => {
    setDeletedWorkflows([]);
    message.info("Recycle bin emptied");
  };

  const deleteFromBin = (wfId) => {
    setDeletedWorkflows((prev) => prev.filter((w) => w.id !== wfId));
    message.success("Deleted permanently");
  };

  const runTest = async () => {
    if (!activeWf?.id) return;
    let data = {};
    try { data = JSON.parse(testInput); }
    catch { message.error("Invalid JSON in test data"); return; }
    setTestRunning(true);
    setTestResult(null);
    // Reset highlights before run
    setExecHighlight({ nodes: new Set(), edges: new Set() });
    setRfNodes((prev) => prev.map((n) => ({ ...n, data: { ...n.data, execStatus: null } })));
    setRfEdges((prev) => prev.map((e) => ({ ...e, animated: false, style: { strokeWidth: 2 } })));
    try {
      const result = await executeWorkflow({ workflow_id: activeWf.id, data, username: user?.username });
      setTestResult(result);
      // Highlight traversed path on canvas
      const hl = parseExecHighlights(result.trace);
      setExecHighlight(hl);
      setRfNodes((prev) => prev.map((n) => ({
        ...n, data: { ...n.data, execStatus: hl.nodes.has(n.id) ? "traversed" : null },
      })));
      setRfEdges((prev) => prev.map((e) => {
        const taken = hl.edges.has(`${e.source}?${e.target}`);
        return taken
          ? { ...e, animated: true, style: { strokeWidth: 3, stroke: "#52c41a" } }
          : { ...e, animated: false, style: { strokeWidth: 2 } };
      }));
      setActiveTab("canvas");
    } catch (err) {
      message.error("Execution failed: " + err.message);
    } finally {
      setTestRunning(false);
    }
  };

  const loadExecDocs = async () => {
    setExecDocsLoading(true);
    try {
      const docs = await getDocuments();
      setExecDocs(docs.filter((d) => d.status === "completed"));
    } catch { message.error("Failed to load documents"); }
    finally { setExecDocsLoading(false); }
  };

  const loadDocumentData = async (docId) => {
    if (!docId) { setTestInput("{\n  \n}"); setExecDocId(null); return; }
    setExecDocId(docId);
    setExecDocLoading(true);
    try {
      try {
        // Try post-processing for structured fields first
        const pp = await postProcessDocument(docId);
        const fields = pp.extracted_fields || pp.fields || {};
        setTestInput(JSON.stringify(Object.keys(fields).length ? fields : pp, null, 2));
      } catch {
        // Fall back to raw OCR text
        const ocr = await getOCR(docId);
        setTestInput(JSON.stringify({ text: ocr.data?.text || "" }, null, 2));
      }
    } catch { message.error("Failed to load document data"); }
    finally { setExecDocLoading(false); }
  };

  const exportAsJSON = () => {
    if (!activeWf) return;
    const def = definitionFromFlow(rfNodes, rfEdges, activeWf.definition);
    const payload = { name: activeWf.name, document_type: activeWf.document_type, definition: def };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `${activeWf.name.replace(/\s+/g, "_")}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const exportAsXML = () => {
    if (!activeWf) return;
    const def = definitionFromFlow(rfNodes, rfEdges, activeWf.definition);
    const xml  = definitionToXml(def, activeWf.name);
    const blob = new Blob([xml], { type: "application/xml" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `${activeWf.name.replace(/\s+/g, "_")}.xml`; a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e) => {
    const file = e.target.files?.[0];
    if (!file || isGse(activeWf) || wfViewMode) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        let def;
        if (file.name.endsWith(".xml")) {
          def = xmlToDefinition(ev.target.result);
        } else {
          const parsed = JSON.parse(ev.target.result);
          def = parsed.definition || parsed;
        }
        setActiveWf((prev) => ({ ...prev, definition: def }));
        message.success("Workflow imported successfully");
      } catch {
        message.error("Failed to parse import file  ensure it is valid JSON or XML");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const loadExecutions = async () => {
    if (!activeWf?.id) return;
    setLoadingExec(true);
    try {
      const data = await getWorkflowExecutions(activeWf.id);
      setExecutions(data);
    } catch {
      message.error("Failed to load executions");
    } finally {
      setLoadingExec(false);
    }
  };

  const execCols = [
    {
      title: "Status", dataIndex: "status", key: "status", width: 110,
      render: (s) => {
        const cfg = {
          completed: { color: "success",    icon: <CheckCircleOutlined /> },
          running:   { color: "processing", icon: <SyncOutlined spin /> },
          pending:   { color: "warning",    icon: <ClockCircleOutlined /> },
          failed:    { color: "error",      icon: <CloseCircleOutlined /> },
        }[s] || { color: "default" };
        return <Tag icon={cfg.icon} color={cfg.color}>{s}</Tag>;
      },
    },
    {
      title: "Result", dataIndex: "final_result", key: "final_result", width: 160,
      render: (r) => {
        if (!r) return <Text type="secondary">—</Text>;
        const colors = {
          approved: "success",   eligible:    "success",
          denied:   "error",     ineligible:  "error",
          needs_review: "warning", refer:     "warning",
        };
        return <Tag color={colors[r] || "blue"}>{r.replace(/_/g, " ").toUpperCase()}</Tag>;
      },
    },
    {
      title: "Error", dataIndex: "error", key: "error", ellipsis: true,
      render: (e) => e
        ? <Text type="danger" style={{ fontSize: 12 }} title={e}>{e}</Text>
        : null,
    },
    {
      title: "Created", dataIndex: "created_at", key: "created_at", width: 140,
      render: (v) => v ? (
        <Tooltip title={v}>
          <Text style={{ fontSize: 12 }}>{dayjs(v).fromNow()}</Text>
        </Tooltip>
      ) : "—",
    },
    {
      title: "Updated", dataIndex: "updated_at", key: "updated_at", width: 140,
      render: (v) => v ? (
        <Tooltip title={v}>
          <Text style={{ fontSize: 12 }}>{dayjs(v).fromNow()}</Text>
        </Tooltip>
      ) : "—",
    },
  ];

  const activeGseMeta = activeWf ? GSE_META[activeWf.name] : null;
  const isReadonly    = isGse(activeWf) || wfViewMode;

  return (
    <div className="wfb-root">

      {}
      <div className={`wfb-sidebar${sidebarOpen ? "" : " wfb-sidebar-closed"}`}>

        {}
        <div className="wfb-section-head">
          <span className="wfb-section-head-title">GSE Evaluations</span>
          {seedingGse && <Spin size="small" />}
        </div>

        {loadingList && gseWorkflows.length === 0 ? (
          <div className="wfb-gse-loading"><Spin size="small" /></div>
        ) : (
          Object.values(GSE_NAMES).map((name) => {
            const meta = GSE_META[name];
            const wf = gseWorkflows.find((w) => w.name === name);
            if (!wf && !loadingList && !seedingGse) return null;
            return (
              <div
                key={name}
                className={`wfb-gse-item${activeWf?.name === name ? " active" : ""}${!wf ? " loading" : ""}`}
                style={{ borderLeftColor: meta.color }}
                onClick={() => wf && openWorkflow(wf.id)}
              >
                <div className="wfb-gse-badge" style={{ background: meta.color }}>{meta.code}</div>
                <div className="wfb-gse-info">
                  <div className="wfb-gse-name">{meta.label}</div>
                  <div className="wfb-gse-sub">{meta.sub}</div>
                </div>
                {wf && (
                  <Tag color={wf.is_active ? "green" : "default"} className="u-ui-112">
                    {wf.is_active ? "on" : "off"}
                  </Tag>
                )}
                {!wf && <Spin size="small" className="u-ml-auto" />}
              </div>
            );
          })
        )}

        {}
        <div className="wfb-section-head wfb-section-head-custom">
          <span className="wfb-section-head-title">Custom Workflows</span>
          <Space size={2}>
            <Tooltip title="Browse templates">
              <Button
                size="small" type="text" icon={<AppstoreOutlined />}
                onClick={() => setTemplatesOpen(true)}
                className="u-ui-111"
              />
            </Tooltip>
            <Button
              size="small" type="text" icon={<PlusOutlined />}
              onClick={openCreateForm}
              className="u-ui-111"
            />
          </Space>
        </div>

        <div className="wfb-wf-list">
          {loadingList ? (
            <Spin className="u-wfb-wf-list" />
          ) : customWorkflows.length === 0 ? (
            <div className="wfb-empty">No custom workflows</div>
          ) : (
            customWorkflows.map((wf) => {
              const badge = wf.definition?._meta?.code || wfInitials(wf.name);
              const color = wfBadgeColor(wf.name);
              const locked = lockedWorkflows.has(wf.id);
              return (
              <div
                key={wf.id}
                className={`wfb-wf-item${activeWf?.id === wf.id ? " active" : ""}`}
                style={{ borderLeftColor: activeWf?.id === wf.id ? color : "transparent" }}
                onClick={() => openWorkflow(wf.id)}
              >
                <div className="wfb-wf-badge" style={{ background: color }}>{badge}</div>
                <div className="wfb-wf-body">
                  <div className="wfb-wf-item-name">{wf.name}</div>
                  <div className="wfb-wf-item-meta">
                    <Tag color={wf.is_active ? "green" : "default"} className="u-fs-10">
                      {wf.is_active ? "active" : "inactive"}
                    </Tag>
                    {wf.document_type && <Tag className="u-fs-10">{wf.document_type}</Tag>}
                  </div>
                </div>
                <div className="wfb-wf-item-actions">
                  <Tooltip title={locked ? "Unlock (Edit mode)" : "Lock (View-only)"}>
                    <Button
                      size="small" type="text"
                      icon={locked ? <LockOutlined style={{ color: "#faad14" }} /> : <UnlockOutlined />}
                      onClick={(e) => toggleWfLock(wf.id, e)}
                    />
                  </Tooltip>
                  <Button size="small" type="text" icon={<EditOutlined />}
                    onClick={(e) => { e.stopPropagation(); openEditForm(wf); }} />
                  <Popconfirm
                    title="Delete this workflow?"
                    onConfirm={() => handleDelete(wf.id)}
                    okText="Delete" okButtonProps={{ danger: true }}
                  >
                    <Button size="small" type="text" danger icon={<DeleteOutlined />}
                      onClick={(e) => e.stopPropagation()} />
                  </Popconfirm>
                </div>
              </div>
              );
            })
          )}
        </div>

        {}
        <div
          className="wfb-section-head wfb-section-bin"
          onClick={() => setBinOpen((o) => !o)}
        >
          <DeleteOutlined className="u-ui-92" />
          <span className="wfb-section-head-title">Recycle Bin</span>
          {deletedWorkflows.length > 0 && (
            <Tag className="u-wfb-section-head-tit">{deletedWorkflows.length}</Tag>
          )}
          <span className="u-ui-110">{binOpen ? "?" : "?"}</span>
        </div>
        {binOpen && (
          <div className="wfb-bin-list">
            {deletedWorkflows.length === 0 ? (
              <div className="wfb-empty u-p-10px-14px">Empty</div>
            ) : (
              <>
                <div className="u-ui-109">
                  <Button size="small" type="link" danger onClick={emptyBin} className="u-ui-108">
                    Empty bin
                  </Button>
                </div>
                {deletedWorkflows.map((wf) => (
                  <div key={`${wf.id}-${wf.deletedAt}`} className="wfb-bin-item">
                    <span className="wfb-bin-item-name" title={wf.name}>{wf.name}</span>
                    <Space size={2}>
                      <Button
                        size="small" type="text" icon={<RestOutlined />}
                        onClick={() => restoreWorkflow(wf)}
                        title="Restore"
                      />
                      <Popconfirm
                        title="Delete forever?"
                        description="This cannot be undone."
                        onConfirm={() => deleteFromBin(wf.id)}
                        okText="Delete forever"
                        okButtonProps={{ danger: true }}
                      >
                        <Button size="small" type="text" danger icon={<DeleteOutlined />} title="Delete forever" />
                      </Popconfirm>
                    </Space>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {}
      <div className="wfb-main">
        {!activeWf ? (
          <div className="wfb-no-selection">
            <ApartmentOutlined className="u-wfb-no-selection" />
            <div className="wfb-no-selection-title">No Workflow Selected</div>
            <div className="wfb-no-selection-sub">Choose a GSE evaluation pipeline or a custom workflow from the sidebar</div>
          </div>
        ) : (
          <>
            {}
            <div className="wfb-toolbar">
              <div className="wfb-toolbar-left">
                <Button
                  type="text" size="small"
                  icon={sidebarOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
                  onClick={() => setSidebarOpen((o) => !o)}
                  title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                />
                {activeGseMeta && (
                  <div className="wfb-toolbar-gse-badge" style={{ background: activeGseMeta.color }}>
                    {activeGseMeta.code}
                  </div>
                )}
                <Title level={5} className="u-m-0">{activeWf.name}</Title>
                <Tag color={activeWf.is_active ? "green" : "default"}>
                  {activeWf.is_active ? "active" : "inactive"}
                </Tag>
              </div>
              <div className="wfb-toolbar-right">
                {isReadonly ? (
                  <Tag icon={<LockOutlined />} color="default" className="u-ml-4">Read-only</Tag>
                ) : (
                  <Button size="small" icon={<SaveOutlined />} type="primary" onClick={saveWorkflow}>Save</Button>
                )}
                <Dropdown
                  menu={{
                    items: [
                      { key: "json", label: "Export JSON", icon: <DownloadOutlined />, onClick: exportAsJSON },
                      { key: "xml",  label: "Export XML",  icon: <DownloadOutlined />, onClick: exportAsXML  },
                    ],
                  }}
                  trigger={["click"]}
                >
                  <Button size="small" icon={<DownloadOutlined />}>Export</Button>
                </Dropdown>
                {!isReadonly && (
                  <>
                    <Button size="small" icon={<UploadOutlined />} onClick={() => importInputRef.current?.click()}>
                      Import
                    </Button>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".json,.xml"
                      style={{ display: "none" }}
                      onChange={handleImport}
                    />
                  </>
                )}
              </div>
            </div>

            {}
            <Tabs
              activeKey={activeTab}
              onChange={(key) => { setActiveTab(key); if (key === "executions") loadExecutions(); }}
              className="wfb-tabs"
              tabBarExtraContent={
                activeTab === "canvas" && !isReadonly && (
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: Object.entries(NODE_TYPES_META).map(([type, meta]) => ({
                        key: type,
                        icon: (
                          <span className="wfb-addmenu-dot" style={{ background: meta.color }} />
                        ),
                        label: (
                          <span className="wfb-addmenu-item">
                            <span className="wfb-addmenu-icon" style={{ color: meta.color }}>{meta.icon}</span>
                            {meta.label}
                          </span>
                        ),
                        onClick: () => addNode(type),
                      })),
                    }}
                    placement="bottomRight"
                  >
                    <Button size="small" type="primary" icon={<PlusOutlined />} className="wfb-addnode-btn">
                      Add Node
                    </Button>
                  </Dropdown>
                )
              }
            >
              <TabPane tab="Canvas" key="canvas">
                <div className="wfb-canvas-wrap">
                  <ReactFlow
                    nodes={rfNodes} edges={rfEdges}
                    onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
                    onConnect={isReadonly ? undefined : onConnect}
                    onNodeDragStop={isReadonly ? undefined : onNodeDragStop}
                    nodesDraggable={!isReadonly}
                    nodeTypes={CUSTOM_NODE_TYPES} fitView
                  >
                    <Background variant="dots" gap={16} size={1} />
                    <Controls showInteractive={!isReadonly} />
                    <MiniMap
                      nodeColor={(n) => NODE_TYPES_META[n.data?.nodeType]?.color || "#999"}
                      maskColor="rgba(120,120,120,0.15)"
                      className="u-ui-107"
                    />
                  </ReactFlow>

                  {/* Execution result overlay */}
                  {execHighlight.nodes.size > 0 && testResult && (() => {
                    const fr  = testResult.final_result;
                    const cfg = fr ? (DECISION_CONFIG[fr] || { color: "#1677ff", label: fr.replace(/_/g, " ").toUpperCase() }) : null;
                    return (
                      <div className="wfb-canvas-overlay">
                        <div className="wfb-canvas-overlay-header">
                          <span className="wfb-canvas-overlay-title">Last Execution</span>
                          <Button
                            size="small" type="text" icon={<CloseCircleOutlined />}
                            className="wfb-canvas-overlay-close"
                            onClick={() => {
                              setExecHighlight({ nodes: new Set(), edges: new Set() });
                              setTestResult(null);
                              setRfNodes((prev) => prev.map((n) => ({ ...n, data: { ...n.data, execStatus: null } })));
                              setRfEdges((prev) => prev.map((e) => ({ ...e, animated: false, style: { strokeWidth: 2 } })));
                            }}
                          />
                        </div>
                        {cfg
                          ? <div className="wfb-canvas-overlay-verdict" style={{ color: cfg.color }}>{cfg.label}</div>
                          : <div className="wfb-canvas-overlay-verdict">{testResult.status || "completed"}</div>
                        }
                        <div className="wfb-canvas-overlay-meta">
                          {execHighlight.nodes.size} node{execHighlight.nodes.size !== 1 ? "s" : ""} traversed
                        </div>
                        <Button size="small" type="link" className="wfb-canvas-overlay-detail"
                          onClick={() => setActiveTab("test")}>
                          View full result ?
                        </Button>
                      </div>
                    );
                  })()}
                </div>
              </TabPane>

              <TabPane tab="Nodes" key="nodes">
                <div className="wfb-nodes-table">
                  <Table size="small" dataSource={activeWf.definition?.nodes || []} rowKey="id" pagination={false}
                    columns={[
                      { title: "ID", dataIndex: "id", key: "id", width: 140 },
                      { title: "Type", dataIndex: "type", key: "type", width: 110,
                        render: (t) => <Tag color={NODE_TYPES_META[t]?.color}>{t}</Tag> },
                      { title: "Label", dataIndex: "label", key: "label" },
                      { title: "Actions", key: "actions", width: 100,
                        render: (_, row) => isReadonly ? (
                          <Button size="small" icon={<EyeOutlined />} onClick={() => openNodeEditor(row.id)}>View</Button>
                        ) : (
                          <Space>
                            <Button size="small" icon={<EditOutlined />} onClick={() => openNodeEditor(row.id)} />
                            <Popconfirm title="Remove node?" onConfirm={() => removeNode(row.id)} okButtonProps={{ danger: true }}>
                              <Button size="small" danger icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        ),
                      },
                    ]}
                  />
                </div>
              </TabPane>

              <TabPane tab="JSON" key="json">
                <pre className="wfb-json-preview">
                  {JSON.stringify(definitionFromFlow(rfNodes, rfEdges, activeWf.definition), null, 2)}
                </pre>
              </TabPane>

              <TabPane tab="Test" key="test">
                <div className="wfb-test-panel">

                  {/* Mode selector */}
                  <div className="wfb-test-mode-bar">
                    <Radio.Group
                      value={execMode}
                      onChange={(e) => {
                        const v = e.target.value;
                        setExecMode(v);
                        if (v === "document" && execDocs.length === 0) loadExecDocs();
                      }}
                      optionType="button"
                      buttonStyle="solid"
                      size="small"
                      className="wfb-mode-toggle"
                    >
                      <Radio.Button value="json"><CodeOutlined /> JSON Input</Radio.Button>
                      <Radio.Button value="document"><FileSearchOutlined /> From Document</Radio.Button>
                    </Radio.Group>
                  </div>

                  {/* Document picker (document mode only) */}
                  {execMode === "document" && (
                    <div className="wfb-test-doc-picker">
                      <Select
                        loading={execDocsLoading}
                        showSearch
                        allowClear
                        placeholder="Search documents"
                        value={execDocId || undefined}
                        onChange={(id) => loadDocumentData(id || null)}
                        className="wfb-test-doc-select"
                        optionFilterProp="label"
                        options={execDocs.map((d) => ({
                          label: d.name,
                          value: d.id,
                          docType: d.type,
                        }))}
                        optionRender={(opt) => (
                          <Space>
                            <FileTextOutlined />
                            <span>{opt.data.label}</span>
                            {opt.data.docType && <Tag className="u-fs-10">{opt.data.docType}</Tag>}
                          </Space>
                        )}
                      />
                      {execDocLoading && (
                        <div className="wfb-test-doc-loading">
                          <Spin size="small" /> Extracting fields from document
                        </div>
                      )}
                      {execDocId && !execDocLoading && (
                        <div className="wfb-test-doc-hint">
                          Extracted fields are loaded below. Edit if needed, then run the workflow.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Input textarea (both modes) */}
                  <div className="wfb-test-input-section">
                    <Text strong className="wfb-test-label">
                      {execMode === "document" ? "Input Fields (extracted  editable)" : "Input Data (JSON)"}
                    </Text>
                    <Input.TextArea
                      rows={8}
                      value={testInput}
                      onChange={(e) => setTestInput(e.target.value)}
                      className="u-ui-106 wfb-test-textarea"
                      placeholder='{"field": "value"}'
                      disabled={execDocLoading}
                    />
                    <Button
                      type="primary" icon={<PlayCircleOutlined />}
                      loading={testRunning}
                      disabled={execMode === "document" && (!execDocId || execDocLoading)}
                      onClick={runTest}
                      className="wfb-test-run-btn"
                    >
                      {execMode === "document" ? "Run on Document" : "Run Workflow"}
                    </Button>
                  </div>

                  {testResult && (
                    <div className="wfb-test-result">
                      <UnderwritingResultDisplay result={testResult} />
                    </div>
                  )}
                </div>
              </TabPane>

              <TabPane tab="Executions" key="executions"
                tabBarExtraContent={
                  <Button size="small" icon={<ReloadOutlined />} onClick={loadExecutions}>Refresh</Button>
                }
              >
                {executions.length > 0 && (() => {
                  const total     = executions.length;
                  const completed = executions.filter((e) => e.status === "completed").length;
                  const failed    = executions.filter((e) => e.status === "failed").length;
                  const running   = executions.filter((e) => e.status === "running" || e.status === "pending").length;
                  const rate      = Math.round((completed / total) * 100);
                  return (
                    <div style={{ display: "flex", gap: 20, padding: "8px 4px 12px", flexWrap: "wrap", borderBottom: "1px solid var(--ant-color-border, #f0f0f0)", marginBottom: 8 }}>
                      {[
                        { label: "Total Runs",   value: total,     color: undefined },
                        { label: "Completed",    value: completed, color: "#52c41a" },
                        { label: "Failed",       value: failed,    color: failed > 0 ? "#ff4d4f" : undefined },
                        { label: "In Progress",  value: running,   color: running > 0 ? "#1677ff" : undefined },
                        { label: "Success Rate", value: `${rate}%`, color: rate >= 80 ? "#52c41a" : rate >= 50 ? "#fa8c16" : "#ff4d4f" },
                      ].map(({ label, value, color }) => (
                        <div key={label} style={{ textAlign: "center", minWidth: 60 }}>
                          <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.2, color }}>{value}</div>
                          <Text type="secondary" style={{ fontSize: 11 }}>{label}</Text>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <Table
                  size="small"
                  dataSource={executions}
                  rowKey="id"
                  columns={execCols}
                  loading={loadingExec}
                  pagination={{ pageSize: 10 }}
                  expandable={{
                    expandedRowRender: (row) => (
                      <pre style={{ fontSize: 11, maxHeight: 220, overflow: "auto", margin: 0, background: "var(--ant-color-bg-layout, #f5f5f5)", padding: 10, borderRadius: 4 }}>
                        {JSON.stringify(row.execution_trace, null, 2)}
                      </pre>
                    ),
                    rowExpandable: (row) => Boolean(row.execution_trace),
                  }}
                />
              </TabPane>
            </Tabs>
          </>
        )}
      </div>

      {}
      <NodeDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        readonly={nodeDrawerReadonly}
        form={nodeForm}
        rules={rules}
        editingNode={editingNode}
        onSave={saveNodeEdit}
      />
      <WorkflowFormModal
        open={wfFormOpen}
        editingWf={editingWf}
        form={wfForm}
        onOk={submitWfForm}
        onCancel={() => setWfFormOpen(false)}
      />

      {}
      <Modal
        title={<span><AppstoreOutlined style={{ marginRight: 8 }} />Workflow Templates</span>}
        open={templatesOpen}
        onCancel={() => setTemplatesOpen(false)}
        footer={null}
        width={680}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, padding: "8px 0" }}>
          {WORKFLOW_TEMPLATES.map((tpl) => (
            <div
              key={tpl.key}
              style={{
                border: "1px solid var(--ant-color-border, #d9d9d9)",
                borderRadius: 8,
                padding: "14px 16px",
                cursor: "pointer",
                transition: "box-shadow 0.2s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.15)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = ""; }}
              onClick={() => useFromTemplate(tpl)}
            >
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{tpl.name}</div>
              <div style={{ fontSize: 12, color: "var(--ant-color-text-secondary, #888)", marginBottom: 8 }}>{tpl.description}</div>
              <Space size={4} wrap>
                {tpl.tags.map((t) => <Tag key={t} style={{ fontSize: 11 }}>{t}</Tag>)}
              </Space>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}