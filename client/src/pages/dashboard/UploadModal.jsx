import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  InboxOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import {
  Button,
  List,
  message,
  Modal,
  Progress,
  Space,
  Typography,
  Upload,
} from "antd";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { uploadDocument } from "../../services/documentService";

const { Text } = Typography;

export default function UploadModal({ open, onClose, onUploaded }) {
  const navigate = useNavigate();
  const [uploadFiles, setUploadFiles] = useState([]);

  const handleClose = () => {
    setUploadFiles([]);
    onClose();
  };

  const processFile = async (file) => {
    const uid = file.uid || `${Date.now()}-${Math.random()}`;
    setUploadFiles((prev) => [
      ...prev,
      { uid, name: file.name, size: file.size, status: "uploading", percent: 0 },
    ]);
    try {
      const result = await uploadDocument(file, (percent) => {
        setUploadFiles((prev) => prev.map((f) => (f.uid === uid ? { ...f, percent } : f)));
      });
      setUploadFiles((prev) =>
        prev.map((f) => (f.uid === uid ? { ...f, status: "done", percent: 100, docId: result.id } : f))
      );
      message.success(`${file.name} uploaded successfully`);
      onUploaded?.();
    } catch (error) {
      setUploadFiles((prev) =>
        prev.map((f) => (f.uid === uid ? { ...f, status: "error", percent: 0 } : f))
      );
      message.error(`${file.name} failed: ${error.message}`);
    }
  };

  const viewLastUpload = () => {
    const lastDone = uploadFiles.findLast((f) => f.status === "done");
    if (lastDone?.docId) navigate(`/viewer/${lastDone.docId}`);
    handleClose();
  };

  return (
    <Modal
      title="Upload Documents"
      open={open}
      onCancel={handleClose}
      footer={
        uploadFiles.some((f) => f.status === "done") ? (
          <Space>
            <Button onClick={handleClose}>Close</Button>
            <Button type="primary" onClick={viewLastUpload}>
              View Last Upload
            </Button>
          </Space>
        ) : null
      }
      width={560}
      destroyOnHidden
    >
      <Upload.Dragger
        name="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.docx,.doc,.xlsx,.xls"
        fileList={[]}
        showUploadList={false}
        beforeUpload={(file) => {
          if (!/\.(pdf|png|jpg|jpeg|tiff?|docx?|xlsx?)$/i.test(file.name)) {
            message.error(`${file.name} is not a supported file type`);
            return Upload.LIST_IGNORE;
          }
          if (file.size / 1024 / 1024 > 50) {
            message.error("File must be smaller than 50MB");
            return Upload.LIST_IGNORE;
          }
          return false;
        }}
        onChange={(info) => {
          if (info.file.status === undefined) processFile(info.file);
        }}
        style={{ marginBottom: uploadFiles.length > 0 ? 16 : 0 }}
      >
        <p className="u-ui-41">
          <InboxOutlined />
        </p>
        <p className="u-ui-40">Click or drag files here to upload</p>
        <p className="u-ui-39">PDF, Images, Word, Excel &mdash; Max 50 MB per file</p>
      </Upload.Dragger>

      {uploadFiles.length > 0 && (
        <List
          size="small"
          dataSource={uploadFiles}
          renderItem={(file) => (
            <List.Item
              extra={
                file.status === "done" ? (
                  <Button
                    type="link"
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => {
                      navigate(`/viewer/${file.docId}`);
                      handleClose();
                    }}
                  >
                    View
                  </Button>
                ) : null
              }
            >
              <List.Item.Meta
                avatar={
                  file.status === "uploading" ? (
                    <LoadingOutlined spin className="u-ui-38" />
                  ) : file.status === "done" ? (
                    <CheckCircleOutlined className="u-ui-37" />
                  ) : (
                    <CloseCircleOutlined className="u-ui-36" />
                  )
                }
                title={<Text ellipsis className="u-maxw-300">{file.name}</Text>}
                description={
                  file.status === "uploading" ? (
                    <Progress percent={file.percent} size="small" />
                  ) : file.status === "done" ? (
                    <Text type="success" className="u-fs-12">Completed</Text>
                  ) : (
                    <Text type="danger" className="u-fs-12">Failed</Text>
                  )
                }
              />
            </List.Item>
          )}
        />
      )}
    </Modal>
  );
}
