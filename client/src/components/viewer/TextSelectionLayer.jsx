import {
  CopyOutlined,
  HighlightOutlined,
  SelectOutlined,
} from "@ant-design/icons";
import { Button, message, Popover, Space, Tooltip, Typography } from "antd";
import { useCallback, useRef, useState } from "react";

const { Text } = Typography;

export default function TextSelectionLayer({
  width,
  height,

  mode, 
  onTextSelected,
  ocrText = "",

  pageNumber = 1,
}) {
  const [isSelecting, setIsSelecting] = useState(false);
  const [selection, setSelection] = useState(null);
  const [selections, setSelections] = useState([]);
  const [showPopover, setShowPopover] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState({ x: 0, y: 0 });
  const containerRef = useRef(null);
  const startPosRef = useRef({ x: 0, y: 0 });

  const getRelativePosition = useCallback((e) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }, []);

  const handleMouseDown = useCallback(
    (e) => {
      if (!mode) return;
      e.preventDefault();
      e.stopPropagation();

      const pos = getRelativePosition(e);
      startPosRef.current = pos;
      setIsSelecting(true);
      setShowPopover(false);
      setSelection({
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
      });
    },
    [mode, getRelativePosition],
  );

  const handleMouseMove = useCallback(
    (e) => {
      if (!isSelecting || !mode) return;

      const pos = getRelativePosition(e);
      const start = startPosRef.current;

      setSelection({
        x: Math.min(start.x, pos.x),
        y: Math.min(start.y, pos.y),
        width: Math.abs(pos.x - start.x),
        height: Math.abs(pos.y - start.y),
      });
    },
    [isSelecting, mode, getRelativePosition],
  );

  const handleMouseUp = useCallback(
    (e) => {
      if (!isSelecting || !mode) return;

      setIsSelecting(false);

      if (selection && selection.width > 10 && selection.height > 10) {
        const pos = getRelativePosition(e);
        setPopoverPosition({ x: pos.x, y: pos.y });
        setShowPopover(true);

        if (mode === "highlight") {

          const newSelection = {
            ...selection,
            id: Date.now(),
            color: "rgba(255, 235, 59, 0.4)",
            pageNumber,
          };
          setSelections((prev) => [...prev, newSelection]);
        }
      } else {
        setSelection(null);
      }
    },
    [isSelecting, mode, selection, getRelativePosition, pageNumber],
  );

  const extractTextFromSelection = useCallback(() => {
    if (!ocrText || !selection) return "";

    const totalArea = width * height;
    const selectionArea = selection.width * selection.height;
    const selectionRatio = selectionArea / totalArea;

    const totalLength = ocrText.length;
    const startRatio = (selection.y / height) * 0.8; 
    const extractLength = Math.max(
      50,
      Math.floor(totalLength * selectionRatio * 2),
    );
    const startPos = Math.floor(totalLength * startRatio);
    const endPos = Math.min(totalLength, startPos + extractLength);

    const extracted = ocrText.slice(startPos, endPos).trim();
    return extracted || "No text found in selected area";
  }, [ocrText, selection, width, height]);

  const handleCopySelection = useCallback(() => {
    const text = extractTextFromSelection();
    navigator.clipboard
      .writeText(text)
      .then(() => {
        message.success("Text copied to clipboard");
        onTextSelected?.(text, selection);
      })
      .catch(() => {
        message.error("Failed to copy text");
      });
    setShowPopover(false);
    setSelection(null);
  }, [extractTextFromSelection, onTextSelected, selection]);

  const handleAddHighlight = useCallback(() => {
    if (selection) {
      const newSelection = {
        ...selection,
        id: Date.now(),
        color: "rgba(255, 235, 59, 0.4)",
        text: extractTextFromSelection(),
        pageNumber,
      };
      setSelections((prev) => [...prev, newSelection]);
      message.success("Text highlighted");
    }
    setShowPopover(false);
    setSelection(null);
  }, [selection, extractTextFromSelection, pageNumber]);

  const handleClearSelection = useCallback(() => {
    setShowPopover(false);
    setSelection(null);
  }, []);

  const removeHighlight = useCallback((id) => {
    setSelections((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const clearAllHighlights = useCallback(() => {
    setSelections([]);
    message.info("All highlights cleared");
  }, []);

  if (!mode && selections.length === 0) return null;

  const popoverContent = (
    <Space direction="vertical" size="small">
      <Text type="secondary" className="u-fs-12">
        Selected area: {selection?.width?.toFixed(0)}x
        {selection?.height?.toFixed(0)}px
      </Text>
      <Space>
        <Tooltip title="Copy extracted text">
          <Button
            type="primary"
            size="small"
            icon={<CopyOutlined />}
            onClick={handleCopySelection}
          >
            Copy Text
          </Button>
        </Tooltip>
        <Tooltip title="Highlight this area">
          <Button
            size="small"
            icon={<HighlightOutlined />}
            onClick={handleAddHighlight}
          >
            Highlight
          </Button>
        </Tooltip>
        <Button size="small" onClick={handleClearSelection}>
          Cancel
        </Button>
      </Space>
    </Space>
  );

  return (
    <div
      ref={containerRef}
      className="u-ui-33" style={{ width: width || "100%", height: height || "100%", cursor: mode === "select"
            ? "crosshair"
            : mode === "highlight"
              ? "text"
              : "default", pointerEvents: mode ? "auto" : "none" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        if (isSelecting) {
          setIsSelecting(false);
          setSelection(null);
        }
      }}
    >

      {selections
        .filter((s) => s.pageNumber === pageNumber)
        .map((sel) => (
          <div
            key={sel.id}
            className="u-ui-32" style={{ left: sel.x, top: sel.y, width: sel.width, height: sel.height, backgroundColor: sel.color }}
            onClick={(e) => {
              e.stopPropagation();
              if (window.confirm("Remove this highlight?")) {
                removeHighlight(sel.id);
              }
            }}
            title="Click to remove highlight"
          />
        ))}

      {selection && selection.width > 0 && selection.height > 0 && (
        <div
          className="u-ui-31" style={{ left: selection.x, top: selection.y, width: selection.width, height: selection.height, backgroundColor: isSelecting
              ? "rgba(24, 144, 255, 0.2)"
              : "rgba(24, 144, 255, 0.3)", border: `2px dashed ${isSelecting ? "#1890ff" : "#096dd9"}` }}
        />
      )}

      {showPopover && selection && (
        <Popover
          content={popoverContent}
          open={showPopover}
          placement="bottom"
          trigger="click"
        >
          <div
            className="u-ui-30" style={{ left: popoverPosition.x - 5, top: popoverPosition.y - 5 }}
          />
        </Popover>
      )}

      {mode && (
        <div
          className="u-ui-29"
        >
          {mode === "select" ? <SelectOutlined /> : <HighlightOutlined />}
          {mode === "select" ? "Select Area" : "Highlight Text"}
        </div>
      )}

      {selections.length > 0 && (
        <div
          className="u-ui-28"
        >
          <Button size="small" danger onClick={clearAllHighlights}>
            Clear Highlights ({selections.length})
          </Button>
        </div>
      )}
    </div>
  );
}
