import { CloseOutlined, DragOutlined, LockOutlined, UnlockOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';

export default function SelectionBox({
  selection,
  zoom,
  isSelected,
  onUpdate,
  onDelete,
  onClick,
  locked = false,
  onToggleLock,
  isSectionArea = false,
  isHighlighted = false,
}) {
  if (!selection || typeof selection !== 'object') {
    return null;
  }
  
  const boxRef = useRef(null);
  const selectionRef = useRef(selection);
  const [isResizing, setIsResizing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [resizeHandle, setResizeHandle] = useState(null);
  const startPosRef = useRef({ x: 0, y: 0, boxX: 0, boxY: 0, width: 0, height: 0 });

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  const handleMouseDown = useCallback(
    (e, handle = null) => {
      if (locked) return;
      
      e.stopPropagation();
      
      if (handle) {
        setIsResizing(true);
        setResizeHandle(handle);
      } else {
        setIsDragging(true);
      }

      startPosRef.current = {
        x: e.clientX,
        y: e.clientY,
        boxX: selection.x,
        boxY: selection.y,
        width: selection.width,
        height: selection.height,
      };

      onClick?.();
    },
    [selection, onClick, locked]
  );

  useEffect(() => {
    if (!isDragging && !isResizing) return;

    const handleMouseMove = (e) => {
      const deltaX = (e.clientX - startPosRef.current.x) / zoom;
      const deltaY = (e.clientY - startPosRef.current.y) / zoom;

      if (isDragging) {
        onUpdate({
          ...selectionRef.current,
          x: Math.max(0, startPosRef.current.boxX + deltaX),
          y: Math.max(0, startPosRef.current.boxY + deltaY),
        });
      } else if (isResizing) {
        const { boxX, boxY, width, height } = startPosRef.current;
        let newBox = { ...selectionRef.current };

        switch (resizeHandle) {
          case 'nw':
            newBox.x = Math.max(0, boxX + deltaX);
            newBox.y = Math.max(0, boxY + deltaY);
            newBox.width = Math.max(20, width - deltaX);
            newBox.height = Math.max(20, height - deltaY);
            break;
          case 'ne':
            newBox.y = Math.max(0, boxY + deltaY);
            newBox.width = Math.max(20, width + deltaX);
            newBox.height = Math.max(20, height - deltaY);
            break;
          case 'sw':
            newBox.x = Math.max(0, boxX + deltaX);
            newBox.width = Math.max(20, width - deltaX);
            newBox.height = Math.max(20, height + deltaY);
            break;
          case 'se':
            newBox.width = Math.max(20, width + deltaX);
            newBox.height = Math.max(20, height + deltaY);
            break;
          case 'n':
            newBox.y = Math.max(0, boxY + deltaY);
            newBox.height = Math.max(20, height - deltaY);
            break;
          case 's':
            newBox.height = Math.max(20, height + deltaY);
            break;
          case 'e':
            newBox.width = Math.max(20, width + deltaX);
            break;
          case 'w':
            newBox.x = Math.max(0, boxX + deltaX);
            newBox.width = Math.max(20, width - deltaX);
            break;
          default:
            break;
        }

        onUpdate(newBox);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
      setResizeHandle(null);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing, resizeHandle, onUpdate, zoom]);

  const style = {
    position: 'absolute',
    left: `${selection.x * zoom}px`,
    top: `${selection.y * zoom}px`,
    width: `${selection.width * zoom}px`,
    height: `${selection.height * zoom}px`,
    border: `${isHighlighted ? '3px' : '2px'} ${isSectionArea ? 'dashed' : 'solid'} ${
      isHighlighted
        ? '#ff4d4f'
        : isSelected 
        ? (isSectionArea ? '#1890ff' : '#52c41a')
        : (isSectionArea ? '#597ef7' : '#95de64')
    }`,
    backgroundColor: isHighlighted
      ? 'rgba(255, 77, 79, 0.15)'
      : isSelected 
      ? (isSectionArea ? 'rgba(24, 144, 255, 0.08)' : 'rgba(82, 196, 26, 0.08)')
      : (isSectionArea ? 'rgba(89, 126, 247, 0.05)' : 'rgba(149, 222, 100, 0.05)'),
    cursor: locked ? 'default' : isDragging ? 'grabbing' : 'grab',
    boxSizing: 'border-box',
    pointerEvents: 'auto',
    transition: isDragging || isResizing ? 'none' : 'all 0.2s',
    boxShadow: isHighlighted ? '0 0 10px rgba(255, 77, 79, 0.5)' : 'none',
  };

  const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  const getHandleStyle = (position) => {
    const size = 8;
    const offset = -4;
    const base = {
      position: 'absolute',
      width: `${size}px`,
      height: `${size}px`,
      backgroundColor: '#1890ff',
      border: '1px solid #fff',
      borderRadius: '50%',
      pointerEvents: 'auto',
      cursor: `${position}-resize`,
      opacity: locked ? 0 : 1,
    };

    const positions = {
      nw: { top: offset, left: offset },
      n: { top: offset, left: '50%', transform: 'translateX(-50%)' },
      ne: { top: offset, right: offset },
      e: { top: '50%', right: offset, transform: 'translateY(-50%)' },
      se: { bottom: offset, right: offset },
      s: { bottom: offset, left: '50%', transform: 'translateX(-50%)' },
      sw: { bottom: offset, left: offset },
      w: { top: '50%', left: offset, transform: 'translateY(-50%)' },
    };

    return { ...base, ...positions[position] };
  };

  return (
    <div
      ref={boxRef}
      style={style}
      onMouseDown={(e) => handleMouseDown(e)}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      {/* Label */}
      {selection.label && (
        <div
          style={{
            position: 'absolute',
            top: '-22px',
            left: '0',
            backgroundColor: isSelected 
              ? (isSectionArea ? '#1890ff' : '#52c41a')
              : (isSectionArea ? '#597ef7' : '#95de64'),
            color: '#fff',
            padding: '2px 8px',
            borderRadius: '3px',
            fontSize: '12px',
            whiteSpace: 'nowrap',
            fontWeight: 500,
            pointerEvents: 'none',
          }}
        >
          {selection.label}
        </div>
      )}

      {/* Controls */}
      {isSelected && (
        <div
          style={{
            position: 'absolute',
            top: '-32px',
            right: '0',
            display: 'flex',
            gap: '4px',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <Tooltip title={locked ? 'Unlock' : 'Lock'}>
            <Button
              type="text"
              size="small"
              icon={locked ? <LockOutlined /> : <UnlockOutlined />}
              onClick={(e) => {
                e.stopPropagation();
                onToggleLock?.();
              }}
              style={{
                backgroundColor: '#fff',
                border: '1px solid #d9d9d9',
                padding: '0 4px',
                height: '24px',
              }}
            />
          </Tooltip>
          <Tooltip title="Delete">
            <Button
              type="text"
              size="small"
              danger
              icon={<CloseOutlined />}
              onClick={(e) => {
                e.stopPropagation();
                onDelete?.();
              }}
              style={{
                backgroundColor: '#fff',
                border: '1px solid #d9d9d9',
                padding: '0 4px',
                height: '24px',
              }}
            />
          </Tooltip>
        </div>
      )}

      {/* Resize Handles */}
      {isSelected &&
        !locked &&
        handles.map((handle) => (
          <div
            key={handle}
            style={getHandleStyle(handle)}
            onMouseDown={(e) => handleMouseDown(e, handle)}
          />
        ))}

      {/* Drag Handle */}
      {isSelected && !locked && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            color: '#1890ff',
            fontSize: '20px',
            opacity: 0.5,
          }}
        >
          <DragOutlined />
        </div>
      )}

      {/* Coordinates Display */}
      {isSelected && (
        <div
          style={{
            position: 'absolute',
            bottom: '-22px',
            left: '0',
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            color: '#fff',
            padding: '2px 6px',
            borderRadius: '3px',
            fontSize: '10px',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {`x:${Math.round(selection.x)} y:${Math.round(selection.y)} w:${Math.round(
            selection.width
          )} h:${Math.round(selection.height)}`}
        </div>
      )}
    </div>
  );
}
