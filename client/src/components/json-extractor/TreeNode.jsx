import {
  AppstoreAddOutlined,
  AimOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  FolderOutlined,
  LockOutlined,
  UnlockOutlined,
} from '@ant-design/icons';
import { Button, Dropdown, Space, Tag, Tooltip, Typography } from 'antd';
import { useEffect, useRef } from 'react';
import { useDrag, useDrop } from 'react-dnd';

const { Text } = Typography;

const DRAG_TYPES = {
  FIELD: 'field',
  SECTION: 'section',
};

export default function TreeNode({
  node,
  level = 0,
  isSelected,
  onSelect,
  onEdit,
  onDelete,
  onDuplicate,
  onMoveField,
  onToggleLock,
  onToggleVisibility,
  parentId,
}) {
  const ref = useRef(null);
  const isField = node.type !== 'section';

  const [{ isDragging }, drag] = useDrag({
    type: isField ? DRAG_TYPES.FIELD : DRAG_TYPES.SECTION,
    item: { id: node.id, type: node.type, parentId },
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
    canDrag: isField, // Only fields can be dragged
  });

  const [{ isOver, canDrop }, drop] = useDrop({
    accept: DRAG_TYPES.FIELD,
    drop: (item) => {
      if (item.id !== node.id && node.type === 'section') {
        onMoveField?.(item.id, node.id);
      }
    },
    canDrop: (item) => node.type === 'section' && item.id !== node.id,
    collect: (monitor) => ({
      isOver: monitor.isOver(),
      canDrop: monitor.canDrop(),
    }),
  });

  useEffect(() => {
    if (isField) {
      drag(ref);
    } else {
      drop(ref);
    }
  }, [isField, drag, drop]);

  const getFieldIcon = (type) => {
    const iconMap = {
      text: '📝',
      number: '🔢',
      date: '📅',
      checkbox: '☑️',
      radio: '🔘',
      'multi-line': '📄',
      table: '📊',
      signature: '✍️',
    };
    return iconMap[type] || '📋';
  };

  const menuItems = [
    {
      key: 'edit',
      icon: <EditOutlined />,
      label: 'Edit',
      onClick: () => onEdit?.(node),
    },
    {
      key: 'duplicate',
      icon: <CopyOutlined />,
      label: 'Duplicate',
      onClick: () => onDuplicate?.(node),
    },
    isField && {
      key: 'lock',
      icon: node.locked ? <UnlockOutlined /> : <LockOutlined />,
      label: node.locked ? 'Unlock' : 'Lock',
      onClick: () => onToggleLock?.(node),
    },
    {
      key: 'visibility',
      icon: node.hidden ? <EyeOutlined /> : <EyeInvisibleOutlined />,
      label: node.hidden ? 'Show' : 'Hide',
      onClick: () => onToggleVisibility?.(node),
    },
    { type: 'divider' },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      label: 'Delete',
      danger: true,
      onClick: () => onDelete?.(node),
    },
  ].filter(Boolean);

  const nodeStyle = {
    padding: '8px 12px',
    paddingLeft: `${level * 20 + 12}px`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: isSelected
      ? '#e6f7ff'
      : isOver && canDrop
      ? '#d9f7be'
      : isDragging
      ? '#f0f0f0'
      : 'transparent',
    borderLeft: isSelected ? '3px solid #1890ff' : '3px solid transparent',
    cursor: isField ? 'grab' : 'pointer',
    opacity: isDragging ? 0.5 : node.hidden ? 0.5 : 1,
    transition: 'all 0.2s',
    borderRadius: '4px',
    margin: '2px 4px',
  };

  const handleClick = () => {
    onSelect?.(node);
  };

  return (
    <div ref={ref} style={nodeStyle} onClick={handleClick}>
      <Space size={8} style={{ flex: 1, minWidth: 0 }}>
        {isField ? (
          <span style={{ fontSize: '16px', flexShrink: 0 }}>
            {getFieldIcon(node.type)}
          </span>
        ) : (
          <FolderOutlined style={{ color: '#faad14', fontSize: '16px', flexShrink: 0 }} />
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <Text
            strong={!isField}
            ellipsis
            style={{
              fontSize: isField ? '13px' : '14px',
              color: node.hidden ? '#999' : '#000',
            }}
          >
            {node.name}
          </Text>

          {isField && (
            <div style={{ fontSize: '11px', color: '#999', marginTop: 2 }}>
              {node.type}
              {node.locked && ' • 🔒'}
              {node.validation?.required && ' • Required'}
              {node.coordinates && (
                <Tooltip title={`Position: (${Math.round(node.coordinates.x)}, ${Math.round(node.coordinates.y)}) • Size: ${Math.round(node.coordinates.width)}×${Math.round(node.coordinates.height)}`}>
                  <Tag 
                    icon={<AimOutlined />} 
                    color="green" 
                    style={{ 
                      margin: '0 0 0 4px', 
                      fontSize: '10px',
                      padding: '0 4px',
                      lineHeight: '16px'
                    }}
                  >
                    Page {node.page || 1}
                  </Tag>
                </Tooltip>
              )}
            </div>
          )}

          {!isField && node.coordinates && (
            <div style={{ fontSize: '11px', color: '#999', marginTop: 2 }}>
              <Tooltip title={`Section area: (${Math.round(node.coordinates.x)}, ${Math.round(node.coordinates.y)}) • Size: ${Math.round(node.coordinates.width)}×${Math.round(node.coordinates.height)}`}>
                <Tag 
                  icon={<AimOutlined />} 
                  color="blue" 
                  style={{ 
                    margin: 0, 
                    fontSize: '10px',
                    padding: '0 4px',
                    lineHeight: '16px'
                  }}
                >
                  Area defined • Page {node.page || 1}
                </Tag>
              </Tooltip>
            </div>
          )}
        </div>
      </Space>

      <Space size={4} onClick={(e) => e.stopPropagation()}>
        {node.locked && (
          <Tooltip title="Locked">
            <LockOutlined style={{ color: '#999', fontSize: '12px' }} />
          </Tooltip>
        )}

        <Dropdown menu={{ items: menuItems }} trigger={['click']} placement="bottomRight">
          <Button
            type="text"
            size="small"
            icon={<AppstoreAddOutlined />}
            style={{
              opacity: 0.6,
              padding: '2px 4px',
              height: '24px',
            }}
            onClick={(e) => e.stopPropagation()}
          />
        </Dropdown>
      </Space>
    </div>
  );
}
