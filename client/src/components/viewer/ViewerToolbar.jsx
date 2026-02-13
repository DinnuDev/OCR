import {
  BorderOutlined,
  ColumnWidthOutlined,
  DownloadOutlined,
  EditOutlined,
  ExpandOutlined,
  FontSizeOutlined,
  FullscreenOutlined,
  HighlightOutlined,
  LeftOutlined,
  LineOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PrinterOutlined,
  RightOutlined,
  RotateRightOutlined,
  SearchOutlined,
  SelectOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from "@ant-design/icons";
import {
  Button,
  Divider,
  Dropdown,
  InputNumber,
  Slider,
  Space,
  Tooltip,
} from "antd";
import { useState } from "react";

const zoomLevels = [
  { value: 0.5, label: "50%" },
  { value: 0.75, label: "75%" },
  { value: 1, label: "100%" },
  { value: 1.25, label: "125%" },
  { value: 1.5, label: "150%" },
  { value: 2, label: "200%" },
  { value: 3, label: "300%" },
];

const annotationTools = [
  { key: "select", icon: <SelectOutlined />, label: "Select Area" },
  { key: "highlight", icon: <HighlightOutlined />, label: "Highlight" },
  { key: "rectangle", icon: <BorderOutlined />, label: "Rectangle" },
  { key: "text", icon: <FontSizeOutlined />, label: "Text" },
  { key: "freehand", icon: <LineOutlined />, label: "Freehand" },
];

export default function ViewerToolbar({
  scale,
  currentPage,
  totalPages,
  // rotation, // Available for future use
  annotationMode,
  thumbnailsVisible,
  onZoomIn,
  onZoomOut,
  // onZoomReset, // Available for future use
  onFitWidth,
  onFitPage,
  onScaleChange,
  onPageChange,
  onPrevPage,
  onNextPage,
  onRotate,
  onToggleSearch,
  onToggleThumbnails,
  onAnnotationModeChange,
}) {
  const [pageInput, setPageInput] = useState(currentPage);

  const handlePageInputChange = (value) => {
    setPageInput(value);
  };

  const handlePageInputBlur = () => {
    if (pageInput >= 1 && pageInput <= totalPages) {
      onPageChange(pageInput);
    } else {
      setPageInput(currentPage);
    }
  };

  const handlePageInputKeyDown = (e) => {
    if (e.key === "Enter") {
      handlePageInputBlur();
    }
  };

  // Update page input when currentPage changes
  if (pageInput !== currentPage && document.activeElement?.type !== "number") {
    setPageInput(currentPage);
  }

  const handlePrint = () => {
    window.print();
  };

  const handleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  };

  const annotationMenuItems = annotationTools.map((tool) => ({
    key: tool.key,
    icon: tool.icon,
    label: tool.label,
    onClick: () =>
      onAnnotationModeChange(annotationMode === tool.key ? null : tool.key),
  }));

  return (
    <div className="viewer-toolbar">
      {/* Left: Thumbnails Toggle & Page Navigation */}
      <Space size="small">
        <Tooltip
          title={thumbnailsVisible ? "Hide thumbnails" : "Show thumbnails"}
        >
          <Button
            type="text"
            icon={
              thumbnailsVisible ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />
            }
            onClick={onToggleThumbnails}
          />
        </Tooltip>

        <Divider type="vertical" />

        <Tooltip title="Previous page (←)">
          <Button
            type="text"
            icon={<LeftOutlined />}
            onClick={onPrevPage}
            disabled={currentPage <= 1}
          />
        </Tooltip>

        <Space size={4}>
          <InputNumber
            size="small"
            min={1}
            max={totalPages}
            value={pageInput}
            onChange={handlePageInputChange}
            onBlur={handlePageInputBlur}
            onKeyDown={handlePageInputKeyDown}
            style={{ width: 50 }}
          />
          <span style={{ color: "#666" }}>/ {totalPages}</span>
        </Space>

        <Tooltip title="Next page (→)">
          <Button
            type="text"
            icon={<RightOutlined />}
            onClick={onNextPage}
            disabled={currentPage >= totalPages}
          />
        </Tooltip>
      </Space>

      {/* Center: Zoom Controls */}
      <Space size="small">
        <Tooltip title="Zoom out (Ctrl+-)">
          <Button
            type="text"
            icon={<ZoomOutOutlined />}
            onClick={onZoomOut}
            disabled={scale <= 0.25}
          />
        </Tooltip>

        <Slider
          min={0.25}
          max={4}
          step={0.05}
          value={scale}
          onChange={onScaleChange}
          style={{ width: 100 }}
          tooltip={{ formatter: (v) => `${Math.round(v * 100)}%` }}
        />

        <Tooltip title="Zoom in (Ctrl++)">
          <Button
            type="text"
            icon={<ZoomInOutlined />}
            onClick={onZoomIn}
            disabled={scale >= 4}
          />
        </Tooltip>

        <Dropdown
          menu={{
            items: zoomLevels.map((level) => ({
              key: level.value,
              label: level.label,
              onClick: () => onScaleChange(level.value),
            })),
          }}
          trigger={["click"]}
        >
          <Button size="small" style={{ minWidth: 60 }}>
            {Math.round(scale * 100)}%
          </Button>
        </Dropdown>

        <Divider type="vertical" />

        <Tooltip title="Fit width">
          <Button
            type="text"
            icon={<ColumnWidthOutlined />}
            onClick={onFitWidth}
          />
        </Tooltip>

        <Tooltip title="Fit page">
          <Button type="text" icon={<ExpandOutlined />} onClick={onFitPage} />
        </Tooltip>
      </Space>

      {/* Right: Tools */}
      <Space size="small">
        <Tooltip title="Rotate (R)">
          <Button
            type="text"
            icon={<RotateRightOutlined />}
            onClick={onRotate}
          />
        </Tooltip>

        <Divider type="vertical" />

        <Tooltip title="Search (Ctrl+F)">
          <Button
            type="text"
            icon={<SearchOutlined />}
            onClick={onToggleSearch}
          />
        </Tooltip>

        <Dropdown menu={{ items: annotationMenuItems }} trigger={["click"]}>
          <Tooltip title="Annotation tools">
            <Button
              type={annotationMode ? "primary" : "text"}
              icon={<EditOutlined />}
            />
          </Tooltip>
        </Dropdown>

        <Divider type="vertical" />

        <Tooltip title="Print">
          <Button
            type="text"
            icon={<PrinterOutlined />}
            onClick={handlePrint}
          />
        </Tooltip>

        <Tooltip title="Download">
          <Button type="text" icon={<DownloadOutlined />} />
        </Tooltip>

        <Tooltip title="Fullscreen">
          <Button
            type="text"
            icon={<FullscreenOutlined />}
            onClick={handleFullscreen}
          />
        </Tooltip>
      </Space>
    </div>
  );
}
