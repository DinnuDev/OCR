import {
  DeleteOutlined,
  FileOutlined,
  FolderOutlined,
  ReloadOutlined,
  RestOutlined,
} from "@ant-design/icons";
import {
  Button,
  Col,
  Empty,
  List,
  Modal,
  Row,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { message } from "antd";
import { useCallback, useEffect, useState } from "react";
import {
  emptyTrash,
  getTrashItems,
  permanentDeleteDocument,
  permanentDeleteFolder,
  restoreDocument,
  restoreFolder,
} from "../../services/trashService";

const { Title, Text } = Typography;

// ── Format a deletion timestamp nicely ────────────────────────────────────────
function formatDeletedAt(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

// ── Single trashed item row ───────────────────────────────────────────────────
function TrashItem({ item, type, onRestore, onDelete }) {
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [deleteLoading, setDeleteLoading]   = useState(false);

  const handleRestore = async () => {
    setRestoreLoading(true);
    try {
      await onRestore(item);
      message.success(`"${item.name}" restored`);
    } catch (err) {
      message.error(err.message || "Restore failed");
    } finally {
      setRestoreLoading(false);
    }
  };

  const handleDelete = async () => {
    setDeleteLoading(true);
    try {
      await onDelete(item);
      message.success(`"${item.name}" permanently deleted`);
    } catch (err) {
      message.error(err.message || "Delete failed");
    } finally {
      setDeleteLoading(false);
    }
  };

  const icon = type === "folder"
    ? <FolderOutlined style={{ fontSize: 18, color: item.color || "#1677ff" }} />
    : <FileOutlined  style={{ fontSize: 18, color: "#8c8c8c" }} />;

  return (
    <List.Item
      actions={[
        <Tooltip title="Restore" key="restore">
          <Button
            type="text"
            size="small"
            icon={<ReloadOutlined />}
            loading={restoreLoading}
            onClick={handleRestore}
          >
            Restore
          </Button>
        </Tooltip>,
        <Tooltip title="Permanently delete" key="delete">
          <Button
            type="text"
            size="small"
            danger
            icon={<DeleteOutlined />}
            loading={deleteLoading}
            onClick={handleDelete}
          >
            Delete
          </Button>
        </Tooltip>,
      ]}
    >
      <List.Item.Meta
        avatar={icon}
        title={<Text style={{ fontSize: 13 }}>{item.name}</Text>}
        description={
          <Text type="secondary" style={{ fontSize: 11 }}>
            Deleted {formatDeletedAt(item.deleted_at)}
          </Text>
        }
      />
      {type === "folder" && (
        <Tag color="blue" style={{ marginLeft: 8 }}>Folder</Tag>
      )}
    </List.Item>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function RecycleBin({ onFoldersChange, onDocumentsChange }) {
  const [loading, setLoading]   = useState(false);
  const [trash, setTrash]       = useState({ folders: [], documents: [] });
  const [emptyingTrash, setEmptyingTrash] = useState(false);
  const [modal, contextHolder]  = Modal.useModal();

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getTrashItems();
      setTrash({ folders: data.folders ?? [], documents: data.documents ?? [] });
    } catch (err) {
      message.error(err.message || "Failed to load recycle bin");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTrash(); }, [loadTrash]);

  const handleRestoreFolder = async (folder) => {
    await restoreFolder(folder.id);
    onFoldersChange?.();
    loadTrash();
  };

  const handleDeleteFolder = async (folder) => {
    await permanentDeleteFolder(folder.id);
    onFoldersChange?.();
    loadTrash();
  };

  const handleRestoreDocument = async (doc) => {
    await restoreDocument(doc.id);
    onDocumentsChange?.();
    loadTrash();
  };

  const handleDeleteDocument = async (doc) => {
    await permanentDeleteDocument(doc.id);
    onDocumentsChange?.();
    loadTrash();
  };

  const handleEmptyTrash = () => {
    const total = trash.folders.length + trash.documents.length;
    if (total === 0) {
      message.info("Recycle bin is already empty");
      return;
    }
    modal.confirm({
      title: "Empty Recycle Bin",
      content: `This will permanently delete ${total} item${total !== 1 ? "s" : ""}. This cannot be undone.`,
      okText: "Empty Trash",
      okButtonProps: { danger: true },
      onOk: async () => {
        setEmptyingTrash(true);
        try {
          const result = await emptyTrash();
          message.success(
            `Trash emptied: ${result.deleted_folders} folder${result.deleted_folders !== 1 ? "s" : ""}, ` +
            `${result.deleted_documents} file${result.deleted_documents !== 1 ? "s" : ""} deleted`
          );
          onFoldersChange?.();
          onDocumentsChange?.();
          loadTrash();
        } catch (err) {
          message.error(err.message || "Failed to empty trash");
        } finally {
          setEmptyingTrash(false);
        }
      },
    });
  };

  const total = trash.folders.length + trash.documents.length;

  return (
    <div style={{ padding: "16px 24px", height: "100%", overflowY: "auto" }}>
      {contextHolder}

      {/* Header */}
      <Row align="middle" justify="space-between" style={{ marginBottom: 20 }}>
        <Col>
          <Space align="center">
            <RestOutlined style={{ fontSize: 22, color: "#ff4d4f" }} />
            <Title level={4} style={{ margin: 0 }}>Recycle Bin</Title>
            {total > 0 && (
              <Text type="secondary" style={{ fontSize: 13 }}>
                ({total} item{total !== 1 ? "s" : ""})
              </Text>
            )}
          </Space>
        </Col>
        <Col>
          <Space>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={loadTrash}
              loading={loading}
            >
              Refresh
            </Button>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={handleEmptyTrash}
              loading={emptyingTrash}
              disabled={total === 0}
            >
              Empty Trash
            </Button>
          </Space>
        </Col>
      </Row>

      <Spin spinning={loading}>
        {total === 0 && !loading ? (
          <Empty
            image={<RestOutlined style={{ fontSize: 48, color: "#d9d9d9" }} />}
            imageStyle={{ height: 60 }}
            description={<Text type="secondary">Recycle bin is empty</Text>}
          />
        ) : (
          <Row gutter={[0, 24]}>
            {/* Folders section */}
            {trash.folders.length > 0 && (
              <Col span={24}>
                <Text type="secondary" style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>
                  Folders
                </Text>
                <List
                  size="small"
                  dataSource={trash.folders}
                  renderItem={(folder) => (
                    <TrashItem
                      key={folder.id}
                      item={folder}
                      type="folder"
                      onRestore={handleRestoreFolder}
                      onDelete={handleDeleteFolder}
                    />
                  )}
                />
              </Col>
            )}

            {/* Documents section */}
            {trash.documents.length > 0 && (
              <Col span={24}>
                <Text type="secondary" style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>
                  Files
                </Text>
                <List
                  size="small"
                  dataSource={trash.documents}
                  renderItem={(doc) => (
                    <TrashItem
                      key={doc.id}
                      item={doc}
                      type="document"
                      onRestore={handleRestoreDocument}
                      onDelete={handleDeleteDocument}
                    />
                  )}
                />
              </Col>
            )}
          </Row>
        )}
      </Spin>
    </div>
  );
}
