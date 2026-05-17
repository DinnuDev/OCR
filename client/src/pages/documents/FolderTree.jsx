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
  Space,
  Tree,
  Typography,
} from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildFolderTree,
  createFolder,
  deleteFolder,
  getFolders,
  moveFolder,
  updateFolder,
} from "../../services/folderService";

const { Text } = Typography;

// ── Virtual/system node keys ──────────────────────────────────────────────────
export const NODE_ALL          = "__all__";
export const NODE_UNCLASSIFIED = "__unclassified__";
export const NODE_BY_TYPE      = "__by_type__";

// ── Small helper to turn a hex colour string into a CSS colour for Ant ───────
const hexColor = (color) => (typeof color === "object" ? color.toHexString?.() ?? "#1677ff" : color ?? "#1677ff");

// ── Recursive tree rendering ──────────────────────────────────────────────────
function buildAntTreeData(nodes, docTypeCounts, onAction) {
  return nodes.map((node) => ({
    key:       node.id,
    title:     (
      <FolderLabel
        folder={node}
        onAction={onAction}
      />
    ),
    icon:      ({ expanded }) =>
      expanded
        ? <FolderOpenOutlined style={{ color: node.color || "#1677ff" }} />
        : <FolderOutlined    style={{ color: node.color || "#1677ff" }} />,
    children:  node.children?.length
      ? buildAntTreeData(node.children, docTypeCounts, onAction)
      : undefined,
    isLeaf:    !node.children?.length,
    _raw:      node,
  }));
}

// ── Folder label with context menu ───────────────────────────────────────────
function FolderLabel({ folder, onAction }) {
  const menuItems = [
    {
      key:   "rename",
      icon:  <EditOutlined />,
      label: "Rename",
      onClick: () => onAction("rename", folder),
    },
    {
      key:   "new-sub",
      icon:  <FolderAddOutlined />,
      label: "New sub-folder",
      onClick: () => onAction("new-sub", folder),
    },
    { type: "divider" },
    {
      key:     "delete",
      icon:    <DeleteOutlined />,
      label:   "Delete folder",
      danger:  true,
      onClick: () => onAction("delete", folder),
    },
  ];

  return (
    <Space
      size={4}
      style={{ width: "100%", justifyContent: "space-between", paddingRight: 4 }}
    >
      <Text ellipsis style={{ maxWidth: 160, fontSize: 13 }}>{folder.name}</Text>
      <Dropdown menu={{ items: menuItems }} trigger={["click"]} onClick={(e) => e.stopPropagation()}>
        <Button
          type="text"
          size="small"
          icon={<MoreOutlined />}
          className="folder-tree__action-btn"
          onClick={(e) => e.stopPropagation()}
        />
      </Dropdown>
    </Space>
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
      onOk({ ...values, color: hexColor(values.color) });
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
          <ColorPicker showText />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FolderTree({ selectedNode, onSelectNode, docTypeCounts = {} }) {
  const [folders, setFolders]                 = useState([]);
  const [expandedKeys, setExpandedKeys]       = useState([]);
  const [modalState, setModalState]           = useState({ open: false, mode: null, folder: null });
  const [modalLoading, setModalLoading]       = useState(false);
  const [deleteTarget, setDeleteTarget]       = useState(null);
  const [deleteLoading, setDeleteLoading]     = useState(false);

  const loadFolders = useCallback(async () => {
    try {
      const flat = await getFolders();
      setFolders(flat);
    } catch {
      // silently fail — tree just stays empty
    }
  }, []);

  useEffect(() => { loadFolders(); }, [loadFolders]);

  // ── Tree data ───────────────────────────────────────────────────────────────
  const handleAction = useCallback((action, folder) => {
    if (action === "rename") {
      setModalState({ open: true, mode: "rename", folder });
    } else if (action === "new-sub") {
      setModalState({ open: true, mode: "new-sub", folder });
    } else if (action === "delete") {
      setDeleteTarget(folder);
    }
  }, []);

  const tree     = buildFolderTree(folders);
  const antNodes = buildAntTreeData(tree, docTypeCounts, handleAction);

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
  const handleModalOk = async (values) => {
    setModalLoading(true);
    try {
      if (modalState.mode === "rename") {
        await updateFolder(modalState.folder.id, { name: values.name, color: values.color });
        message.success("Folder renamed");
      } else if (modalState.mode === "new-sub") {
        await createFolder({ name: values.name, color: values.color, parent_id: modalState.folder.id });
        message.success("Sub-folder created");
      } else if (modalState.mode === "new-root") {
        await createFolder({ name: values.name, color: values.color });
        message.success("Folder created");
      }
      setModalState({ open: false, mode: null, folder: null });
      await loadFolders();
    } catch (err) {
      message.error(err.message || "Operation failed");
    } finally {
      setModalLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await deleteFolder(deleteTarget.id);
      message.success("Folder deleted");
      setDeleteTarget(null);
      await loadFolders();
      // If the deleted folder was selected, fall back to "all"
      if (selectedNode?.type === "folder" && selectedNode.id === deleteTarget.id) {
        onSelectNode({ type: "all" });
      }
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

  return (
    <div className="folder-tree">
      <Tree
        treeData={treeData}
        selectedKeys={selectedKeys}
        expandedKeys={expandedKeys}
        onExpand={setExpandedKeys}
        onSelect={handleSelect}
        showIcon
        blockNode
        className="folder-tree__tree"
      />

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
        title="Delete Folder"
        open={!!deleteTarget}
        onOk={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        okType="danger"
        okText="Delete"
        confirmLoading={deleteLoading}
      >
        <p>
          Delete <strong>{deleteTarget?.name}</strong>? Documents inside will be moved to the parent folder (or root).
        </p>
      </Modal>
    </div>
  );
}
