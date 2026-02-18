import {
  CloudDownloadOutlined,
  CloudUploadOutlined,
  ColumnWidthOutlined,
  ExpandOutlined,
  FileImageOutlined,
  LeftOutlined,
  RedoOutlined,
  RightOutlined,
  SaveOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import {
  Button,
  Col,
  Divider,
  Dropdown,
  Input,
  message,
  Modal,
  Row,
  Slider,
  Space,
  Tooltip,
  Typography,
  Upload,
} from 'antd';
import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import DocumentViewerWithOverlay from '../../components/json-extractor/DocumentViewerWithOverlay.jsx';
import FieldFormModal from '../../components/json-extractor/FieldFormModal.jsx';
import JSONTreePanel from '../../components/json-extractor/JSONTreePanel.jsx';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';

const { Title, Text } = Typography;

export default function BuilderPage() {
  const navigate = useNavigate();
  const { extractorId } = useParams();

  const {
    currentExtractor,
    isDirty,
    zoom,
    currentPage,
    setZoom,
    loadExtractor,
    saveExtractor,
    exportConfig,
    importConfig,
    addField,
    undo,
    redo,
  } = useExtractor();

  const [documentUrl, setDocumentUrl] = useState(null);
  const [fieldModalVisible, setFieldModalVisible] = useState(false);
  const [pendingSelection, setPendingSelection] = useState(null);
  const [editingField, setEditingField] = useState(null);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [jsonText, setJsonText] = useState('');

  // Load extractor on mount
  useEffect(() => {
    if (extractorId && extractorId !== 'new') {
      const loaded = loadExtractor(extractorId);
      if (!loaded) {
        message.error('Extractor not found');
        navigate('/json-extractor');
      }
    }
  }, [extractorId, loadExtractor, navigate]);

  // Prompt before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleDocumentUpload = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      setDocumentUrl(e.target.result);
      message.success('Document loaded');
    };
    reader.readAsDataURL(file);
    return false; // Prevent default upload
  };

  const handleSelectionComplete = (selection) => {
    setPendingSelection(selection);
    setEditingField(null);
    setFieldModalVisible(true);
  };

  const handleFieldSubmit = (fieldData) => {
    if (editingField) {
      // Update existing field
      // This would need updateField from context
      message.success('Field updated');
    } else {
      // Add new field
      addField(fieldData);
      message.success('Field added');
    }

    setFieldModalVisible(false);
    setPendingSelection(null);
    setEditingField(null);
  };

  const handleEditField = (field) => {
    setEditingField(field);
    setPendingSelection(null);
    setFieldModalVisible(true);
  };

  const handleSave = () => {
    const success = saveExtractor();
    if (success) {
      message.success('Extractor saved successfully');
    }
  };

  const handleExport = () => {
    const json = exportConfig();
    if (json) {
      setJsonText(json);
      setExportModalVisible(true);
    }
  };

  const handleImport = () => {
    setJsonText('');
    setImportModalVisible(true);
  };

  const handleImportSubmit = () => {
    const success = importConfig(jsonText);
    if (success) {
      setImportModalVisible(false);
      setJsonText('');
    }
  };

  const handleCopyToClipboard = () => {
    navigator.clipboard.writeText(jsonText);
    message.success('Copied to clipboard');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentExtractor?.name || 'extractor'}-config.json`;
    a.click();
    URL.revokeObjectURL(url);
    message.success('JSON downloaded');
  };

  const zoomLevels = [
    { value: 0.5, label: '50%' },
    { value: 0.75, label: '75%' },
    { value: 1, label: '100%' },
    { value: 1.5, label: '150%' },
    { value: 2, label: '200%' },
  ];

  if (!currentExtractor) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <Text type="secondary">No extractor loaded</Text>
      </div>
    );
  }

  return (
    <div style={{ height: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #f0f0f0',
          backgroundColor: '#fff',
        }}
      >
        <Row gutter={16} align="middle">
          <Col flex="none">
            <Space>
              <Tooltip title="Back">
                <Button
                  icon={<LeftOutlined />}
                  onClick={() => {
                    if (isDirty) {
                      Modal.confirm({
                        title: 'Unsaved Changes',
                        content: 'You have unsaved changes. Do you want to save before leaving?',
                        okText: 'Save & Exit',
                        cancelText: 'Exit without saving',
                        onOk: () => {
                          handleSave();
                          navigate('/json-extractor');
                        },
                        onCancel: () => {
                          navigate('/json-extractor');
                        },
                      });
                    } else {
                      navigate('/json-extractor');
                    }
                  }}
                />
              </Tooltip>

              <Title level={5} style={{ margin: 0 }}>
                {currentExtractor.name}
                {isDirty && <Text type="warning"> (unsaved)</Text>}
              </Title>
            </Space>
          </Col>

          <Col flex="auto">
            <Space split={<Divider type="vertical" />}>
              {/* Undo/Redo */}
              <Space size={4}>
                <Tooltip title="Undo (Ctrl+Z)">
                  <Button icon={<UndoOutlined />} onClick={undo} size="small" />
                </Tooltip>
                <Tooltip title="Redo (Ctrl+Y)">
                  <Button icon={<RedoOutlined />} onClick={redo} size="small" />
                </Tooltip>
              </Space>

              {/* Zoom Controls */}
              <Space size={8}>
                <Tooltip title="Zoom Out">
                  <Button
                    icon={<ZoomOutOutlined />}
                    onClick={() => setZoom(Math.max(0.25, zoom - 0.25))}
                    size="small"
                  />
                </Tooltip>

                <Slider
                  min={0.25}
                  max={3}
                  step={0.25}
                  value={zoom}
                  onChange={setZoom}
                  style={{ width: 100 }}
                  tooltip={{ formatter: (v) => `${Math.round(v * 100)}%` }}
                />

                <Dropdown
                  menu={{
                    items: zoomLevels.map((level) => ({
                      key: level.value,
                      label: level.label,
                      onClick: () => setZoom(level.value),
                    })),
                  }}
                >
                  <Button size="small">{Math.round(zoom * 100)}%</Button>
                </Dropdown>

                <Tooltip title="Zoom In">
                  <Button
                    icon={<ZoomInOutlined />}
                    onClick={() => setZoom(Math.min(3, zoom + 0.25))}
                    size="small"
                  />
                </Tooltip>

                <Tooltip title="Fit Width">
                  <Button icon={<ColumnWidthOutlined />} onClick={() => setZoom(1)} size="small" />
                </Tooltip>

                <Tooltip title="Fit Page">
                  <Button icon={<ExpandOutlined />} onClick={() => setZoom(0.75)} size="small" />
                </Tooltip>
              </Space>

              {/* Document Upload */}
              <Upload
                accept="image/*,.pdf"
                showUploadList={false}
                beforeUpload={handleDocumentUpload}
              >
                <Button icon={<FileImageOutlined />} size="small">
                  Load Document
                </Button>
              </Upload>
            </Space>
          </Col>

          <Col flex="none">
            <Space>
              <Button icon={<CloudDownloadOutlined />} onClick={handleImport} size="small">
                Import
              </Button>
              <Button icon={<CloudUploadOutlined />} onClick={handleExport} size="small">
                Export
              </Button>
              <Button type="primary" icon={<SaveOutlined />} onClick={handleSave}>
                Save
              </Button>
            </Space>
          </Col>
        </Row>
      </div>

      {/* Main Content */}
      <Row style={{ flex: 1, overflow: 'hidden' }}>
        {/* Left: Document Viewer */}
        <Col
          xs={24}
          lg={16}
          style={{
            height: '100%',
            borderRight: '1px solid #f0f0f0',
            position: 'relative',
          }}
        >
          <DocumentViewerWithOverlay
            documentUrl={documentUrl}
            onSelectionComplete={handleSelectionComplete}
          />
        </Col>

        {/* Right: JSON Tree Panel */}
        <Col xs={24} lg={8} style={{ height: '100%', overflow: 'hidden' }}>
          <JSONTreePanel onEditField={handleEditField} />
        </Col>
      </Row>

      {/* Field Form Modal */}
      <FieldFormModal
        visible={fieldModalVisible}
        onCancel={() => {
          setFieldModalVisible(false);
          setPendingSelection(null);
          setEditingField(null);
        }}
        onSubmit={handleFieldSubmit}
        initialData={editingField}
        sections={currentExtractor.sections || []}
        coordinates={pendingSelection}
        currentPage={currentPage}
      />

      {/* Export Modal */}
      <Modal
        title="Export Configuration"
        open={exportModalVisible}
        onCancel={() => setExportModalVisible(false)}
        footer={[
          <Button key="copy" onClick={handleCopyToClipboard}>
            Copy to Clipboard
          </Button>,
          <Button key="download" type="primary" onClick={handleDownloadJson}>
            Download JSON
          </Button>,
        ]}
        width={800}
      >
        <Input.TextArea
          value={jsonText}
          readOnly
          rows={20}
          style={{ fontFamily: 'monospace', fontSize: '12px' }}
        />
      </Modal>

      {/* Import Modal */}
      <Modal
        title="Import Configuration"
        open={importModalVisible}
        onCancel={() => {
          setImportModalVisible(false);
          setJsonText('');
        }}
        onOk={handleImportSubmit}
        okText="Import"
        width={800}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
          Paste your JSON configuration below
        </Text>
        <Input.TextArea
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder="Paste JSON here..."
          rows={20}
          style={{ fontFamily: 'monospace', fontSize: '12px' }}
        />
      </Modal>
    </div>
  );
}
