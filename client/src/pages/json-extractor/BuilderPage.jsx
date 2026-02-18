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
  StarOutlined,
  ThunderboltOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  Divider,
  Dropdown,
  Empty,
  Input,
  message,
  Modal,
  Row,
  Slider,
  Space,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from 'antd';
import { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DocumentViewerWithOverlay from '../../components/json-extractor/DocumentViewerWithOverlay.jsx';
import FieldFormModal from '../../components/json-extractor/FieldFormModal.jsx';
import JSONTreePanel from '../../components/json-extractor/JSONTreePanel.jsx';
import SelectionTypeMenu from '../../components/json-extractor/SelectionTypeMenu.jsx';
import InlineFieldEditor from '../../components/json-extractor/InlineFieldEditor.jsx';
import InlineSectionEditor from '../../components/json-extractor/InlineSectionEditor.jsx';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';
import { getDocument, extractData } from '../../services/documentService.js';
import { ZOOM_LEVELS, STORAGE_KEYS } from './constants.js';
import { 
  simulateOCR, 
  buildExtractedJSON, 
  downloadJSON, 
  copyToClipboard,
  extractorNeedsNameAndType,
  isValidSelection,
  getFileExtension,
} from './utils.js';
import {
  useAutoSave,
  useUnsavedChangesPrompt,
  useKeyboardShortcuts,
  useDocumentLoader,
  useDocumentUpload,
  useTemplates,
} from './hooks.js';

const { Title, Text } = Typography;

export default function BuilderPage() {
  const navigate = useNavigate();
  const { extractorId } = useParams();
  const [searchParams] = useSearchParams();

  const {
    currentExtractor,
    isDirty,
    zoom,
    currentPage,
    setZoom,
    setCurrentPage,
    loadExtractor,
    saveExtractor,
    updateExtractorInfo,
    exportConfig,
    importConfig,
    addField,
    addSection,
    undo,
    redo,
  } = useExtractor();

  const [documentUrl, setDocumentUrl] = useState(null);
  const [documentId, setDocumentId] = useState(null);
  const [documentType, setDocumentType] = useState(null);
  const [totalPages, setTotalPages] = useState(1);
  const [fieldModalVisible, setFieldModalVisible] = useState(false);
  const [pendingSelection, setPendingSelection] = useState(null);
  const [editingField, setEditingField] = useState(null);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [extractDataModalVisible, setExtractDataModalVisible] = useState(false);
  const [extractedData, setExtractedData] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDocType, setSaveDocType] = useState('');
  
  const [selectionType, setSelectionType] = useState(null);
  const [showTypeMenu, setShowTypeMenu] = useState(false);
  const [ocrPreview, setOcrPreview] = useState('');
  
  const [templateModalVisible, setTemplateModalVisible] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  const { loadTemplates, saveTemplate, deleteTemplate } = useTemplates(STORAGE_KEYS.TEMPLATES);
  const loadDocumentFromBackend = useDocumentLoader(getDocument, updateExtractorInfo);
  const handleDocumentUploadInternal = useDocumentUpload(updateExtractorInfo, currentExtractor);
  
  const handleCancelSelection = () => {
    setPendingSelection(null);
    setShowTypeMenu(false);
    setSelectionType(null);
    setOcrPreview('');
  };

  const handleSave = () => {
    if (extractorNeedsNameAndType(currentExtractor)) {
      setSaveName(currentExtractor.name || '');
      setSaveDocType(currentExtractor.documentType || '');
      setSaveModalVisible(true);
    } else {
      const success = saveExtractor();
      if (success) {
        message.success('Extractor saved successfully');
      }
    }
  };
  
  useAutoSave(currentExtractor, isDirty, saveExtractor);
  useUnsavedChangesPrompt(isDirty);
  useKeyboardShortcuts({
    onEscape: () => {
      if (showTypeMenu || selectionType) {
        handleCancelSelection();
      }
    },
    onSave: handleSave,
  }, true);

  useEffect(() => {
    if (extractorId && extractorId !== 'new') {
      const loaded = loadExtractor(extractorId);
      if (!loaded) {
        message.error('Extractor not found');
        navigate('/json-extractor');
      }
    }
  }, [extractorId, loadExtractor, navigate]);

  useEffect(() => {
    if (currentExtractor && currentExtractor.documentId && currentExtractor.documentUrl) {
      if (documentId !== currentExtractor.documentId) {
        setDocumentId(currentExtractor.documentId);
        setDocumentUrl(currentExtractor.documentUrl);
        setDocumentType(currentExtractor.documentFileType || 'pdf');
        setTotalPages(currentExtractor.documentPages || 1);
      }
    }
  }, [currentExtractor]);

  useEffect(() => {
    const loaded = loadTemplates();
    setTemplates(loaded);
  }, []);

  useEffect(() => {
    const docId = searchParams.get('documentId');
    if (docId) {
      loadDocumentFromBackend(docId, currentExtractor, {
        setDocumentId,
        setDocumentUrl,
        setDocumentType,
        setTotalPages,
      });
    }
  }, [searchParams]);

  const handleDocumentUpload = (file) => {
    return handleDocumentUploadInternal(file, {
      setDocumentUrl,
      setDocumentType,
      setDocumentId,
      setTotalPages,
    });
  };

  const handleSelectionComplete = (selection) => {
    if (!isValidSelection(selection)) {
      message.warning('Invalid selection area');
      return;
    }
    setPendingSelection(selection);
    setShowTypeMenu(true);
    setSelectionType(null);
    
    setOcrPreview(simulateOCR(selection));
  };

  const handleTypeSelected = (type) => {
    setSelectionType(type);
    setShowTypeMenu(false);
  };

  const handleFieldSave = (fieldData) => {
    if (!fieldData || !fieldData.name) {
      message.error('Invalid field data');
      return;
    }
    addField(fieldData);
    message.success('Field added successfully');
    handleCancelSelection();
  };

  const handleSectionSave = (sectionData) => {
    if (!sectionData || !sectionData.name || !sectionData.name.trim()) {
      message.error('Section name is required');
      return;
    }
    addSection({
      name: sectionData.name,
      parentId: sectionData.parentId,
      coordinates: sectionData.coordinates,
      page: sectionData.page,
    });
    message.success('Section added successfully');
    handleCancelSelection();
  };

  const handleFieldSubmit = (fieldData) => {
    if (editingField) {
      message.success('Field updated');
    } else {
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

  const handleSaveWithNameAndType = () => {
    if (!saveName.trim() || !saveDocType.trim()) {
      message.warning('Please enter both name and document type');
      return;
    }

    if (!currentExtractor || !currentExtractor.id) {
      message.error('No extractor to save');
      return;
    }

    try {
      const success = updateExtractorInfo(saveName.trim(), saveDocType.trim());
      
      if (success) {
        setSaveModalVisible(false);
        message.success('Extractor saved successfully');
      }
    } catch (error) {
      message.error('Failed to save extractor');
    }
  };

  const handleSaveAsTemplate = () => {
    if (!currentExtractor || !currentExtractor.sections || currentExtractor.sections.length === 0) {
      message.warning('Please add at least one section before saving as template');
      return;
    }

    const template = {
      id: `template-${Date.now()}`,
      name: currentExtractor.name || 'Untitled Template',
      documentType: currentExtractor.documentType || 'document',
      createdAt: new Date().toISOString(),
      sections: currentExtractor.sections,
    };

    const success = saveTemplate(template);
    if (success) {
      const updated = loadTemplates();
      setTemplates(updated);
    }
  };

  const handleLoadTemplate = (template) => {
    if (!template || !template.sections) {
      message.error('Invalid template data');
      return;
    }
    Modal.confirm({
      title: 'Load Template',
      content: `This will replace your current structure with the template "${template.name || 'Untitled'}". Continue?`,
      onOk: () => {
        try {
          importConfig(JSON.stringify(template));
          setTemplateModalVisible(false);
          message.success('Template loaded successfully');
        } catch (error) {
          message.error('Failed to load template');
        }
      },
    });
  };

  const handleDeleteTemplate = (templateId) => {
    if (!templateId) {
      message.error('Invalid template ID');
      return;
    }
    const success = deleteTemplate(templateId);
    if (success) {
      const updated = loadTemplates();
      setTemplates(updated);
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

  const handleExtractData = async () => {
    if (!currentExtractor || !currentExtractor.sections || currentExtractor.sections.length === 0) {
      message.warning('Please define sections and fields before extracting data');
      return;
    }

    if (!documentId) {
      message.warning('Please upload a document first');
      return;
    }

    const loadingMsg = message.loading('Extracting data from document...', 0);

    try {
      const result = await extractData(documentId, currentExtractor.sections);
      
      loadingMsg();
      
      setExtractedData(JSON.stringify(result.extracted_data, null, 2));
      setExtractDataModalVisible(true);
      message.success('Data extracted successfully');
    } catch (error) {
      loadingMsg();
      console.error('Extraction error:', error);
      message.error(error.message || 'Failed to extract data');
      
      const mockExtracted = buildExtractedJSON(currentExtractor.sections);
      setExtractedData(JSON.stringify(mockExtracted, null, 2));
      setExtractDataModalVisible(true);
    }
  };

  const handleCopyToClipboard = async () => {
    const success = await copyToClipboard(jsonText);
    if (success) {
      message.success('Copied to clipboard');
    } else {
      message.error('Failed to copy');
    }
  };

  const handleDownloadJson = () => {
    const success = downloadJSON(jsonText, `${currentExtractor?.name || 'extractor'}-config.json`);
    if (success) {
      message.success('JSON downloaded');
    } else {
      message.error('Download failed');
    }
  };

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

              <Space size={8}>
                <Title level={5} style={{ margin: 0 }}>
                  {currentExtractor.name}
                </Title>
                {(currentExtractor.name === 'Untitled Extractor' || 
                  currentExtractor.documentType === 'document') && 
                  <Tag color="orange">Draft</Tag>
                }
                {isDirty && <Tag color="gold">Unsaved</Tag>}
              </Space>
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
                    items: ZOOM_LEVELS.map((level) => ({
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

              {/* Template Controls */}
              <Space size={4}>
                <Tooltip title="Save as Template">
                  <Button icon={<StarOutlined />} onClick={handleSaveAsTemplate} size="small">
                    Template
                  </Button>
                </Tooltip>
                <Tooltip title="Load Template">
                  <Button
                    icon={<ThunderboltOutlined />}
                    onClick={() => setTemplateModalVisible(true)}
                    size="small"
                  >
                    Load
                  </Button>
                </Tooltip>
              </Space>

              {/* Page Navigation */}
              {totalPages > 1 && (
                <Space size={8}>
                  <Tooltip title="Previous Page">
                    <Button
                      icon={<LeftOutlined />}
                      onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                      disabled={currentPage <= 1}
                      size="small"
                    />
                  </Tooltip>
                  <Text style={{ fontSize: '14px' }}>
                    Page {currentPage} / {totalPages}
                  </Text>
                  <Tooltip title="Next Page">
                    <Button
                      icon={<RightOutlined />}
                      onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                      disabled={currentPage >= totalPages}
                      size="small"
                    />
                  </Tooltip>
                </Space>
              )}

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
              <Button icon={<ThunderboltOutlined />} onClick={handleExtractData} size="small" type="primary" ghost>
                Extract Data
              </Button>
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
          <div style={{ position: 'relative', height: '100%' }}>
            <DocumentViewerWithOverlay
              documentUrl={documentUrl}
              documentId={documentId}
              documentType={documentType}
              totalPages={totalPages}
              onSelectionComplete={handleSelectionComplete}
            />
            
            {/* Selection Type Menu */}
            {showTypeMenu && pendingSelection && (
              <SelectionTypeMenu
                selection={pendingSelection}
                zoom={zoom}
                onSelectType={handleTypeSelected}
                onCancel={handleCancelSelection}
              />
            )}

            {/* Inline Field Editor */}
            {selectionType === 'field' && pendingSelection && (
              <InlineFieldEditor
                selection={pendingSelection}
                zoom={zoom}
                sections={currentExtractor?.sections || []}
                ocrPreview={ocrPreview}
                onSave={handleFieldSave}
                onCancel={handleCancelSelection}
              />
            )}

            {/* Inline Section Editor */}
            {selectionType === 'section' && pendingSelection && (
              <InlineSectionEditor
                selection={pendingSelection}
                zoom={zoom}
                sections={currentExtractor?.sections || []}
                onSave={handleSectionSave}
                onCancel={handleCancelSelection}
                ocrPreview={ocrPreview}
              />
            )}
          </div>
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

      {/* Extract Data Modal */}
      <Modal
        title="Extracted Data Preview"
        open={extractDataModalVisible}
        onCancel={() => setExtractDataModalVisible(false)}
        footer={[
          <Button key="copy" onClick={async () => {
            const success = await copyToClipboard(extractedData);
            if (success) message.success('Copied to clipboard');
          }}>
            Copy to Clipboard
          </Button>,
          <Button key="download" type="primary" onClick={() => {
            const success = downloadJSON(
              extractedData,
              `extracted-data-${currentExtractor?.name || 'document'}-${Date.now()}.json`
            );
            if (success) message.success('Downloaded');
          }}>
            Download JSON
          </Button>,
        ]}
        width={800}
      >
        <div style={{ marginBottom: 12 }}>
          <Text type="secondary">
            This is a preview of the data structure that will be extracted based on your defined sections and fields.
            Actual text extraction requires connecting to an OCR service.
          </Text>
        </div>
        <Input.TextArea
          value={extractedData}
          readOnly
          rows={20}
          style={{ fontFamily: 'monospace', fontSize: '12px' }}
        />
      </Modal>

      {/* Save Modal */}
      <Modal
        title="Save Extractor"
        open={saveModalVisible}
        onCancel={() => {
          setSaveModalVisible(false);
          setSaveName('');
          setSaveDocType('');
        }}
        onOk={handleSaveWithNameAndType}
        okText="Save"
        okButtonProps={{
          disabled: !saveName.trim() || !saveDocType.trim(),
        }}
      >
        <Space direction="vertical" size={16} style={{ width: '100%', marginTop: 16 }}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              Extractor Name <Text type="danger">*</Text>
            </Text>
            <Input
              placeholder="e.g., Invoice Extractor, Medical Form Parser"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onPressEnter={() => {
                if (saveName.trim() && saveDocType.trim()) {
                  handleSaveWithNameAndType();
                }
              }}
              autoFocus
            />
          </div>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              Document Type <Text type="danger">*</Text>
            </Text>
            <Input
              placeholder="e.g., Invoice, Medical Form, ID Card"
              value={saveDocType}
              onChange={(e) => setSaveDocType(e.target.value)}
              onPressEnter={() => {
                if (saveName.trim() && saveDocType.trim()) {
                  handleSaveWithNameAndType();
                }
              }}
            />
          </div>

          <Text type="secondary" style={{ fontSize: '12px' }}>
            Choose a descriptive name that identifies the document layout you're extracting data from.
          </Text>
        </Space>
      </Modal>

      {/* Template Modal */}
      <Modal
        title="Load Template"
        open={templateModalVisible}
        onCancel={() => setTemplateModalVisible(false)}
        footer={null}
        width={600}
      >
        {!Array.isArray(templates) || templates.length === 0 ? (
          <Empty
            description="No templates saved yet"
            style={{ padding: '20px 0' }}
          >
            <Text type="secondary">
              Save your current extractor as a template to reuse it for similar documents
            </Text>
          </Empty>
        ) : (
          <div>
            <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
              Select a template to load its structure
            </Text>
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              {templates.filter(t => t && t.id && t.name).map((template) => (
                <Card
                  key={template.id}
                  size="small"
                  hoverable
                  onClick={() => handleLoadTemplate(template)}
                  extra={
                    <Button
                      type="text"
                      danger
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        Modal.confirm({
                          title: 'Delete Template',
                          content: `Delete "${template.name || 'this template'}"?`,
                          onOk: () => handleDeleteTemplate(template.id),
                        });
                      }}
                    >
                      Delete
                    </Button>
                  }
                >
                  <Space direction="vertical" size={4}>
                    <Text strong>{template.name || 'Untitled'}</Text>
                    <Text type="secondary" style={{ fontSize: '12px' }}>
                      {template.documentType || 'Unknown type'}
                    </Text>
                    <Text type="secondary" style={{ fontSize: '11px' }}>
                      {template.sections?.length || 0} sections •{' '}
                      {template.createdAt ? new Date(template.createdAt).toLocaleDateString() : 'Unknown date'}
                    </Text>
                  </Space>
                </Card>
              ))}
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}
