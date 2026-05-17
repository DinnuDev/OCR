import {
  DeleteOutlined,
  EditOutlined,
  FileOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  InboxOutlined,
  MoreOutlined,
  PlusOutlined,
  RestOutlined,
  SearchOutlined,
  TagsOutlined,
} from "@ant-design/icons";
import {
  Button,
  ColorPicker,
  Dropdown,
  Form,
  Input,
  message,
  Modal,
  notification,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Tooltip,
  Tree,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  buildFolderTree,
  createFolder,
  deleteFolder,
  updateFolder,
} from "../../services/folderService";
import {
  emptyTrash,
  getTrashItems,
  permanentDeleteDocument,
  permanentDeleteFolder,
  restoreDocument,
  restoreFolder,
} from "../../services/trashService";

const { Text } = Typography;

// ── Virtual/system node keys ──────────────────────────────────────────────────
export const NODE_ALL          = "__all__";
export const NODE_UNCLASSIFIED = "__unclassified__";
export const NODE_BY_TYPE      = "__by_type__";

// ── Recursive tree rendering ──────────────────────────────────────────────────
function buildAntTreeData(nodes, docTypeCounts, folderDocCounts, onAction) {
  return nodes.map((node) => ({
    key:       node.id,
    title:     (
      <FolderLabel
        folder={node}
        onAction={onAction}
        docCount={folderDocCounts[node.id] ?? 0}
      />
    ),
    icon:      ({ expanded }) =>
      expanded
        ? <FolderOpenOutlined style={{ color: node.color || "#1677ff" }} />
        : <FolderOutlined    style={{ color: node.color || "#1677ff" }} />,
    children:  node.children?.length
      ? buildAntTreeData(node.children, docTypeCounts, folderDocCounts, onAction)
      : undefined,
    isLeaf:    !node.children?.length,
    _raw:      node,
  }));
}

// ── Folder label with context menu ───────────────────────────────────────────
function FolderLabel({ folder, onAction, docCount = 0 }) {
  const menuItems = [
    {
      key:   "rename",
      icon:  <EditOutlined />,
      label: <Tooltip title="Rename this folder" placement="right" mouseEnterDelay={0.6}><span>Rename</span></Tooltip>,
      title: '',
      onClick: () => onAction("rename", folder),
    },
    {
      key:   "new-sub",
      icon:  <FolderAddOutlined />,
      label: <Tooltip title="Create a child folder inside this one" placement="right" mouseEnterDelay={0.6}><span>New sub-folder</span></Tooltip>,
      title: '',
      onClick: () => onAction("new-sub", folder),
    },
    { type: "divider" },
    {
      key:     "delete",
      icon:    <DeleteOutlined />,
      label:   <Tooltip title="Move folder and its contents to Recycle Bin" placement="right" mouseEnterDelay={0.6}><span>Delete folder</span></Tooltip>,
      title:   '',
      danger:  true,
      onClick: () => onAction("delete", folder),
    },
  ];

  return (
    <div
      style={{ display: "flex", alignItems: "center", width: "100%", gap: 4, paddingRight: 2 }}
    >
      <Text ellipsis style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{folder.name}</Text>
      {docCount > 0 && (
        <Tag style={{ fontSize: 10, padding: "0 4px", lineHeight: "16px", height: 16, marginInlineEnd: 2, flexShrink: 0 }}>
          {docCount}
        </Tag>
      )}
      <Dropdown menu={{ items: menuItems }} trigger={["click"]} onClick={(e) => e.stopPropagation()}>
        <Button
          type="text"
          size="small"
          icon={<MoreOutlined />}
          className="folder-tree__action-btn"
          onClick={(e) => e.stopPropagation()}
        />
      </Dropdown>
    </div>
  );
}

// ── Create/rename modal ───────────────────────────────────────────────────────
function FolderFormModal({ open, title, initialValues, onOk, onCancel, loading }) {
  const [form] = Form.useForm();

  useEffect(() => {
    if (open) {
      form.setFieldsValue(initialValues ?? { name: "", color: "#1677ff" });
    }
  }, [open, initialValues, form]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      const color = typeof values.color === "object"
        ? values.color.toHexString?.() ?? "#1677ff"
        : values.color ?? "#1677ff";
      onOk({ ...values, color });
    } catch {
      // validation failed, keep modal open
    }
  };

  return (
    <Modal
      title={title}
      open={open}
      onOk={handleOk}
      onCancel={onCancel}
      confirmLoading={loading}
      destroyOnClose
    >
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="Folder name" rules={[{ required: true, message: "Required" }]}>
          <Input maxLength={255} />
        </Form.Item>
        <Form.Item name="color" label="Color">
          <ColorPicker
            showText
            presets={[{
              label: "Quick pick",
              colors: ["#1677ff", "#52c41a", "#faad14", "#ff4d4f", "#722ed1", "#13c2c2", "#eb2f96", "#fa8c16", "#8c8c8c"],
            }]}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FolderTree({ selectedNode, onSelectNode, docTypeCounts = {}, folderDocCounts = {}, folders = [], onFoldersChange, onDocumentsChange }) {
  const [expandedKeys, setExpandedKeys]       = useState([]);
  const [folderSearch, setFolderSearch]       = useState("");
  const [modalState, setModalState]           = useState({ open: false, mode: null, folder: null });
  const [modalLoading, setModalLoading]       = useState(false);
  const [deleteTarget, setDeleteTarget]       = useState(null);
  const [deleteLoading, setDeleteLoading]     = useState(false);

  // ── Recycle Bin ──────────────────────────────────────────────────
  const [binOpen, setBinOpen]                 = useState(false);
  const [trashItems, setTrashItems]           = useState({ folders: [], documents: [] });
  const [trashLoading, setTrashLoading]       = useState(false);

  const loadTrash = useCallback(async () => {
    setTrashLoading(true);
    try {
      const data = await getTrashItems();
      setTrashItems({ folders: data.folders ?? [], documents: data.documents ?? [] });
    } catch {
      // silent
    } finally {
      setTrashLoading(false);
    }
  }, []);

  // Load on mount and whenever the folder list changes (a delete just happened)
  useEffect(() => { loadTrash(); }, [loadTrash, folders]);

  const trashTotal = trashItems.folders.length + trashItems.documents.length;

  // Auto-open bin when it has items
  useEffect(() => { if (trashTotal > 0) setBinOpen(true); }, [trashTotal]);

  const handleBinRestoreFolder = async (folder) => {
    try {
      await restoreFolder(folder.id);
      message.success(`“${folder.name}” restored`);
      onFoldersChange?.();
      loadTrash();
    } catch (err) { message.error(err.message || "Restore failed"); }
  };

  const handleBinDeleteFolder = async (folder) => {
    try {
      await permanentDeleteFolder(folder.id);
      message.success("Deleted permanently");
      onFoldersChange?.();
      loadTrash();
    } catch (err) { message.error(err.message || "Delete failed"); }
  };

  const handleBinRestoreDoc = async (doc) => {
    try {
      await restoreDocument(doc.id);
      message.success(`“${doc.name}” restored`);
      onDocumentsChange?.();
      loadTrash();
    } catch (err) { message.error(err.message || "Restore failed"); }
  };

  const handleBinDeleteDoc = async (doc) => {
    try {
      await permanentDeleteDocument(doc.id);
      message.success("Deleted permanently");
      onDocumentsChange?.();
      loadTrash();
    } catch (err) { message.error(err.message || "Delete failed"); }
  };

  const handleEmptyBin = async () => {
    try {
      await emptyTrash();
      message.info("Recycle bin emptied");
      onFoldersChange?.();
      onDocumentsChange?.();
      loadTrash();
    } catch (err) { message.error(err.message || "Failed to empty trash"); }
  };
  const handleAction = useCallback((action, folder) => {
    if (action === "rename") {
      setModalState({ open: true, mode: "rename", folder });
    } else if (action === "new-sub") {
      setModalState({ open: true, mode: "new-sub", folder });
    } else if (action === "delete") {
      setDeleteTarget(folder);
    }
  }, []);

  // ── Folder search filter ──────────────────────────────────────────────────
  const filterFolderTree = (nodes, search) => {
    if (!search) return nodes;
    const lower = search.toLowerCase();
    return nodes.reduce((acc, node) => {
      const filteredChildren = node.children?.length ? filterFolderTree(node.children, search) : [];
      if (node.name.toLowerCase().includes(lower) || filteredChildren.length) {
        acc.push({ ...node, children: filteredChildren.length ? filteredChildren : node.children });
      }
      return acc;
    }, []);
  };
  const collectFolderIds = (nodes) =>
    nodes.reduce((acc, n) => { acc.push(n.id); if (n.children) acc.push(...collectFolderIds(n.children)); return acc; }, []);

  const rawTree          = buildFolderTree(folders);
  const filteredTree     = filterFolderTree(rawTree, folderSearch);
  const antNodes         = buildAntTreeData(filteredTree, docTypeCounts, folderDocCounts, handleAction);
  const searchExpandedKeys = folderSearch ? collectFolderIds(filteredTree) : null;

  // Static virtual nodes always shown at top
  const virtualNodes = [
    {
      key:    NODE_ALL,
      title:  <Text style={{ fontSize: 13 }}>All Documents</Text>,
      icon:   <InboxOutlined style={{ color: "#1677ff" }} />,
      isLeaf: true,
    },
    {
      key:    NODE_UNCLASSIFIED,
      title:  <Text style={{ fontSize: 13 }}>Unclassified</Text>,
      icon:   <FileOutlined  style={{ color: "#8c8c8c" }} />,
      isLeaf: true,
    },
    // "By Type" expands into doc-type sub-nodes
    {
      key:      NODE_BY_TYPE,
      title:    <Text style={{ fontSize: 13 }}>By Type</Text>,
      icon:     <TagsOutlined style={{ color: "#722ed1" }} />,
      isLeaf:   !Object.keys(docTypeCounts).length,
      children: Object.entries(docTypeCounts).map(([dtype, count]) => ({
        key:    `__type__${dtype}`,
        title:  <Text style={{ fontSize: 13 }}>{dtype.toUpperCase()} <Text type="secondary">({count})</Text></Text>,
        icon:   <TagsOutlined style={{ color: "#722ed1" }} />,
        isLeaf: true,
      })),
    },
  ];

  const treeData = [
    ...virtualNodes,
    // Separator header
    {
      key:      "__my_folders__",
      title:    (
        <Space style={{ width: "100%", justifyContent: "space-between", paddingRight: 4 }}>
          <Text type="secondary" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1 }}>My Folders</Text>
          <Button
            type="text"
            size="small"
            icon={<PlusOutlined />}
            onClick={(e) => { e.stopPropagation(); setModalState({ open: true, mode: "new-root", folder: null }); }}
          />
        </Space>
      ),
      icon:     null,
      isLeaf:   true,
      disabled: true,
      selectable: false,
    },
    ...antNodes,
  ];

  // ── Selection ───────────────────────────────────────────────────────────────
  const handleSelect = (keys) => {
    if (!keys.length) return;
    const key = keys[0];
    if (key === "__my_folders__") return;

    if (key === NODE_ALL)          return onSelectNode({ type: "all" });
    if (key === NODE_UNCLASSIFIED) return onSelectNode({ type: "unclassified" });
    if (key === NODE_BY_TYPE)      return onSelectNode({ type: "all" });
    if (key.startsWith("__type__")) return onSelectNode({ type: "by-type", docType: key.replace("__type__", "") });

    // Real folder node
    const flat = key;
    const folder = folders.find((f) => f.id === flat);
    if (folder) {
      onSelectNode({ type: "folder", id: folder.id, name: folder.name, color: folder.color });
    }
  };

  const selectedKeys = selectedNode
    ? selectedNode.type === "all"          ? [NODE_ALL]
    : selectedNode.type === "unclassified" ? [NODE_UNCLASSIFIED]
    : selectedNode.type === "by-type"      ? [`__type__${selectedNode.docType}`]
    : selectedNode.type === "folder"       ? [selectedNode.id]
    : [NODE_ALL]
    : [NODE_ALL];

  // ── Modal handlers ──────────────────────────────────────────────────────────
  // ── Duplicate-name guard ────────────────────────────────────────────────────
  const _isDuplicate = (name, parentId, excludeId = null) => {
    const lower = name.trim().toLowerCase();
    return folders.some(
      (f) =>
        f.name.toLowerCase() === lower &&
        (f.parent_id ?? null) === (parentId ?? null) &&
        f.id !== excludeId,
    );
  };

  const handleModalOk = async (values) => {
    const trimmedName = values.name?.trim() ?? "";

    if (modalState.mode === "rename") {
      const siblingParent = folders.find((f) => f.id === modalState.folder.id)?.parent_id ?? null;
      if (_isDuplicate(trimmedName, siblingParent, modalState.folder.id)) {
        message.warning(`A folder named "${trimmedName}" already exists here.`);
        return;
      }
    } else if (modalState.mode === "new-sub") {
      if (_isDuplicate(trimmedName, modalState.folder.id)) {
        message.warning(`A sub-folder named "${trimmedName}" already exists here.`);
        return;
      }
    } else if (modalState.mode === "new-root") {
      if (_isDuplicate(trimmedName, null)) {
        message.warning(`A folder named "${trimmedName}" already exists.`);
        return;
      }
    }

    setModalLoading(true);
    try {
      if (modalState.mode === "rename") {
        await updateFolder(modalState.folder.id, { name: trimmedName, color: values.color });
        message.success("Folder renamed");
      } else if (modalState.mode === "new-sub") {
        await createFolder({ name: trimmedName, color: values.color, parent_id: modalState.folder.id });
        message.success("Sub-folder created");
      } else if (modalState.mode === "new-root") {
        await createFolder({ name: trimmedName, color: values.color });
        message.success("Folder created");
      }
      setModalState({ open: false, mode: null, folder: null });
      onFoldersChange?.();
    } catch (err) {
      message.error(err.message || "Operation failed");
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    const deletedId   = deleteTarget.id;
    const deletedName = deleteTarget.name;
    try {
      await deleteFolder(deletedId);
      if (selectedNode?.type === "folder" && selectedNode.id === deletedId) {
        onSelectNode({ type: "all" });
      }
      setDeleteTarget(null);
      onFoldersChange?.();
      const notifKey = `undo-delete-${deletedId}`;
      notification.open({
        key:         notifKey,
        message:     `"${deletedName}" moved to Recycle Bin`,
        description: "Click Restore to undo.",
        duration:    8,
        btn: (
          <Button size="small" onClick={async () => {
            notification.destroy(notifKey);
            try {
              await restoreFolder(deletedId);
              onFoldersChange?.();
              loadTrash();
              message.success(`"${deletedName}" restored`);
            } catch { message.error("Restore failed"); }
          }}>Restore</Button>
        ),
      });
    } catch (err) {
      message.error(err.message || "Delete failed");
    } finally {
      setDeleteLoading(false);
    }
  };

  const modalInitial = modalState.mode === "rename"
    ? { name: modalState.folder?.name, color: modalState.folder?.color ?? "#1677ff" }
    : { name: "", color: "#1677ff" };

  const modalTitle = modalState.mode === "rename"     ? "Rename Folder"
                   : modalState.mode === "new-sub"    ? `New sub-folder in "${modalState.folder?.name}"`
                   : "New Folder";

  const handleKeyDown = useCallback((e) => {
    if (!selectedNode || selectedNode.type !== "folder") return;
    const folder = folders.find((f) => f.id === selectedNode.id);
    if (!folder) return;
    if (e.key === "F2")     { e.preventDefault(); handleAction("rename", folder); }
    else if (e.key === "Delete") { e.preventDefault(); setDeleteTarget(folder); }
  }, [selectedNode, folders, handleAction]);

  return (
    <div className="folder-tree" tabIndex={0} onKeyDown={handleKeyDown} style={{ outline: "none" }}>
      <Input
        placeholder="Filter folders…"
        prefix={<SearchOutlined style={{ color: "#8c8c8c" }} />}
        value={folderSearch}
        onChange={(e) => setFolderSearch(e.target.value)}
        allowClear
        size="small"
        style={{ marginBottom: 8 }}
      />
      <Tree
        treeData={treeData}
        selectedKeys={selectedKeys}
        expandedKeys={searchExpandedKeys ?? expandedKeys}
        onExpand={(keys) => { if (!folderSearch) setExpandedKeys(keys); }}
        onSelect={handleSelect}
        showIcon
        showLine={{ showLeafIcon: false }}
        blockNode
        className="folder-tree__tree"
      />

      {/* ── Inline Recycle Bin ── */}
      <div className="ft-bin-section">
        <div className="ft-bin-head" onClick={() => setBinOpen((o) => !o)}>
          <DeleteOutlined style={{ color: "#ff4d4f", fontSize: 12 }} />
          <span className="ft-bin-head-title">Recycle Bin</span>
          {trashTotal > 0 && <Tag className="ft-bin-count">{trashTotal}</Tag>}
          <span className="ft-bin-chevron">{binOpen ? "▲" : "▼"}</span>
        </div>
        {binOpen && (
          <div className="ft-bin-list">
            <Spin spinning={trashLoading} size="small">
              {trashTotal === 0 && !trashLoading ? (
                <div className="ft-bin-empty">Empty</div>
              ) : (
                <>
                  <div className="ft-bin-actions">
                    <Button size="small" type="link" danger onClick={handleEmptyBin}>
                      Empty bin
                    </Button>
                  </div>
                  {trashItems.folders.map((f) => (
                    <div key={f.id} className="ft-bin-item">
                      <FolderOutlined style={{ color: f.color || "#1677ff", flexShrink: 0, fontSize: 12 }} />
                      <span className="ft-bin-item-name" title={f.name}>{f.name}</span>
                      <Space size={2}>
                        <Button size="small" type="text" icon={<RestOutlined />} onClick={() => handleBinRestoreFolder(f)} title="Restore" />
                        <Popconfirm
                          title="Delete forever?"
                          description="This cannot be undone."
                          onConfirm={() => handleBinDeleteFolder(f)}
                          okText="Delete forever"
                          okButtonProps={{ danger: true }}
                        >
                          <Button size="small" type="text" danger icon={<DeleteOutlined />} title="Delete forever" />
                        </Popconfirm>
                      </Space>
                    </div>
                  ))}
                  {trashItems.documents.map((d) => (
                    <div key={d.id} className="ft-bin-item">
                      <FileOutlined style={{ color: "#8c8c8c", flexShrink: 0, fontSize: 12 }} />
                      <span className="ft-bin-item-name" title={d.name}>{d.name}</span>
                      <Space size={2}>
                        <Button size="small" type="text" icon={<RestOutlined />} onClick={() => handleBinRestoreDoc(d)} title="Restore" />
                        <Popconfirm
                          title="Delete forever?"
                          description="This cannot be undone."
                          onConfirm={() => handleBinDeleteDoc(d)}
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
            </Spin>
          </div>
        )}
      </div>

      {/* Create / Rename modal */}
      <FolderFormModal
        open={modalState.open}
        title={modalTitle}
        initialValues={modalInitial}
        onOk={handleModalOk}
        onCancel={() => setModalState({ open: false, mode: null, folder: null })}
        loading={modalLoading}
      />

      {/* Delete confirmation */}
      <Modal
        title="Move to Recycle Bin"
        open={!!deleteTarget}
        onOk={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        okType="danger"
        okText="Move to Trash"
        confirmLoading={deleteLoading}
      >
        <p>
          Move <strong>{deleteTarget?.name}</strong> and all its contents to the Recycle Bin?
        </p>
      </Modal>
    </div>
  );
}
