import {
  AppstoreAddOutlined,
  CaretDownOutlined,
  CaretRightOutlined,
  CodeOutlined,
  FolderAddOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Button, Card, Empty, Input, Modal, Space, Collapse, Typography } from 'antd';
import { useState, useMemo } from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';
import TreeNode from './TreeNode.jsx';

const { Title, Text } = Typography;

export default function JSONTreePanel({ onEditField }) {
  const {
    currentExtractor,
    selectedFieldId,
    selectedSectionId,
    setSelectedField,
    setSelectedSection,
    updateSection,
    deleteSection,
    updateField,
    deleteField,
    moveField,
    addSection,
  } = useExtractor();

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSections, setExpandedSections] = useState({});
  const [sectionModalVisible, setSectionModalVisible] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [editingSection, setEditingSection] = useState(null);
  const [parentSectionId, setParentSectionId] = useState(null);

  // Generate live JSON preview
  const jsonPreview = useMemo(() => {
    if (!currentExtractor?.sections || currentExtractor.sections.length === 0) {
      return {};
    }

    const buildJSON = (sections) => {
      const result = {};
      sections.forEach((section) => {
        if (section.type !== 'section') return;
        
        const sectionData = {};
        if (section.children) {
          section.children.forEach((child) => {
            if (child.type === 'section') {
              // Nested section
              const nested = buildJSON([child]);
              Object.assign(sectionData, nested);
            } else {
              // Field
              sectionData[child.name] = `<${child.fieldType || child.type}>`;
            }
          });
        }
        result[section.name] = sectionData;
      });
      return result;
    };

    return buildJSON(currentExtractor.sections);
  }, [currentExtractor]);

  const toggleSection = (sectionId) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  };

  const handleAddSection = (parentId = null) => {
    setParentSectionId(parentId);
    setEditingSection(null);
    setNewSectionName('');
    setSectionModalVisible(true);
  };

  const handleEditSection = (section) => {
    setEditingSection(section);
    setNewSectionName(section.name);
    setSectionModalVisible(true);
  };

  const handleSectionModalOk = () => {
    if (!newSectionName.trim()) return;

    if (editingSection) {
      updateSection(editingSection.id, { name: newSectionName });
    } else {
      addSection(newSectionName, parentSectionId);
      // Auto-expand parent if adding subsection
      if (parentSectionId) {
        setExpandedSections((prev) => ({ ...prev, [parentSectionId]: true }));
      }
    }

    setSectionModalVisible(false);
    setNewSectionName('');
    setEditingSection(null);
    setParentSectionId(null);
  };

  const handleDeleteSection = (section) => {
    Modal.confirm({
      title: 'Delete Section',
      content: `Are you sure you want to delete "${section.name}" and all its contents?`,
      okText: 'Delete',
      okType: 'danger',
      onOk: () => {
        deleteSection(section.id);
      },
    });
  };

  const handleDeleteField = (field) => {
    Modal.confirm({
      title: 'Delete Field',
      content: `Are you sure you want to delete "${field.name}"?`,
      okText: 'Delete',
      okType: 'danger',
      onOk: () => {
        deleteField(field.id);
      },
    });
  };

  const handleDuplicateField = (field) => {
    // Clone field with new ID
    const newField = {
      ...field,
      id: `field-${Date.now()}`,
      name: `${field.name} (copy)`,
    };
    // Find parent section to add it
    // This is simplified - in real app, track parent better
    console.log('Duplicate field:', newField);
  };

  const handleToggleLock = (field) => {
    updateField(field.id, { locked: !field.locked });
  };

  const handleToggleVisibility = (node) => {
    if (node.type === 'section') {
      updateSection(node.id, { hidden: !node.hidden });
    } else {
      updateField(node.id, { hidden: !node.hidden });
    }
  };

  const filterNodes = (nodes, query) => {
    if (!query) return nodes;

    return nodes
      .map((node) => {
        if (node.type === 'section') {
          const filteredChildren = node.children
            ? filterNodes(node.children, query)
            : [];
          const nameMatch = node.name.toLowerCase().includes(query.toLowerCase());

          if (nameMatch || filteredChildren.length > 0) {
            return {
              ...node,
              children: filteredChildren.length > 0 ? filteredChildren : node.children,
            };
          }
          return null;
        } else {
          return node.name.toLowerCase().includes(query.toLowerCase()) ? node : null;
        }
      })
      .filter(Boolean);
  };

  const renderTree = (nodes, level = 0, parentId = null) => {
    const filtered = filterNodes(nodes, searchQuery);

    return filtered.map((node) => {
      const isSection = node.type === 'section';
      const isExpanded = expandedSections[node.id] !== false; // Default expanded
      const isSelected = isSection
        ? selectedSectionId === node.id
        : selectedFieldId === node.id;

      return (
        <div key={node.id}>
          {isSection && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 12px',
                paddingLeft: `${level * 20 + 12}px`,
                cursor: 'pointer',
                backgroundColor: isSelected ? '#e6f7ff' : 'transparent',
                borderLeft: isSelected ? '3px solid #1890ff' : '3px solid transparent',
                borderRadius: '4px',
                margin: '2px 4px',
              }}
              onClick={() => {
                toggleSection(node.id);
                setSelectedSection(node.id);
              }}
            >
              <Space size={8} style={{ flex: 1 }}>
                <span
                  style={{ fontSize: '12px', color: '#999', cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSection(node.id);
                  }}
                >
                  {isExpanded ? <CaretDownOutlined /> : <CaretRightOutlined />}
                </span>

                <TreeNode
                  node={node}
                  level={0}
                  isSelected={false}
                  onSelect={() => setSelectedSection(node.id)}
                  onEdit={handleEditSection}
                  onDelete={handleDeleteSection}
                  onToggleVisibility={handleToggleVisibility}
                  parentId={parentId}
                />
              </Space>

              <Button
                type="text"
                size="small"
                icon={<FolderAddOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  handleAddSection(node.id);
                }}
                style={{ opacity: 0.6 }}
              />
            </div>
          )}

          {!isSection && (
            <TreeNode
              node={node}
              level={level}
              isSelected={isSelected}
              onSelect={(n) => {
                setSelectedField(n.id);
                setSelectedSection(null);
              }}
              onEdit={onEditField}
              onDelete={handleDeleteField}
              onDuplicate={handleDuplicateField}
              onMoveField={moveField}
              onToggleLock={handleToggleLock}
              onToggleVisibility={handleToggleVisibility}
              parentId={parentId}
            />
          )}

          {isSection && isExpanded && node.children && node.children.length > 0 && (
            <div style={{ marginLeft: '0px' }}>
              {renderTree(node.children, level + 1, node.id)}
            </div>
          )}
        </div>
      );
    });
  };

  const sections = currentExtractor?.sections || [];
  const hasContent = sections.length > 0;

  return (
    <DndProvider backend={HTML5Backend}>
      <Card
        title={
          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
            <Title level={5} style={{ margin: 0 }}>
              Document Structure
            </Title>
            <Button
              type="primary"
              size="small"
              icon={<FolderAddOutlined />}
              onClick={() => handleAddSection()}
            >
              Add Section
            </Button>
          </Space>
        }
        style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
        bodyStyle={{ flex: 1, overflow: 'auto', padding: '12px 0' }}
      >
        <div style={{ padding: '0 12px 12px' }}>
          <Input
            placeholder="Search fields..."
            prefix={<SearchOutlined />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
          />
        </div>

        {/* Live JSON Preview */}
        {hasContent && (
          <Collapse
            size="small"
            items={[
              {
                key: 'json-preview',
                label: (
                  <Space>
                    <CodeOutlined />
                    <Text strong>Live JSON Preview</Text>
                  </Space>
                ),
                children: (
                  <pre
                    style={{
                      backgroundColor: '#f5f5f5',
                      padding: '12px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      maxHeight: '200px',
                      overflow: 'auto',
                      margin: 0,
                      fontFamily: 'monospace',
                    }}
                  >
                    {JSON.stringify(jsonPreview, null, 2)}
                  </pre>
                ),
              },
            ]}
          />
        )}

        {/* prefix={<SearchOutlined />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            allowClear
          />
        </div>

        {hasContent ? (
          <div style={{ flex: 1, overflow: 'auto' }}>{renderTree(sections)}</div>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <Space direction="vertical" size={4}>
                <Text type="secondary">No structure defined yet</Text>
                <Text type="secondary" style={{ fontSize: '12px' }}>
                  Add sections to organize your fields
                </Text>
              </Space>
            }
            style={{ marginTop: '40px' }}
          >
            <Button
              type="primary"
              icon={<FolderAddOutlined />}
              onClick={() => handleAddSection()}
            >
              Create First Section
            </Button>
          </Empty>
        )}

        {/* Statistics */}
        {hasContent && (
          <div
            style={{
              padding: '12px',
              borderTop: '1px solid #f0f0f0',
              backgroundColor: '#fafafa',
              fontSize: '12px',
              color: '#666',
            }}
          >
            <Space split={<span>•</span>}>
              <span>{sections.length} sections</span>
              <span>
                {sections.reduce((acc, s) => {
                  const countFields = (children) => {
                    if (!children) return 0;
                    return children.reduce((count, child) => {
                      if (child.type === 'section') {
                        return count + countFields(child.children);
                      }
                      return count + 1;
                    }, 0);
                  };
                  return acc + countFields(s.children);
                }, 0)}{' '}
                fields
              </span>
            </Space>
          </div>
        )}
      </Card>

      {/* Section Modal */}
      <Modal
        title={editingSection ? 'Edit Section' : 'Add Section'}
        open={sectionModalVisible}
        onOk={handleSectionModalOk}
        onCancel={() => {
          setSectionModalVisible(false);
          setNewSectionName('');
          setEditingSection(null);
          setParentSectionId(null);
        }}
        okText={editingSection ? 'Update' : 'Add'}
      >
        <Input
          placeholder="Section name"
          value={newSectionName}
          onChange={(e) => setNewSectionName(e.target.value)}
          onPressEnter={handleSectionModalOk}
          autoFocus
          style={{ marginTop: 16 }}
        />
        {parentSectionId && (
          <Text type="secondary" style={{ fontSize: '12px', marginTop: 8, display: 'block' }}>
            Will be added as a subsection
          </Text>
        )}
      </Modal>
    </DndProvider>
  );
}
