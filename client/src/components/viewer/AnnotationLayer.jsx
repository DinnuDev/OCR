import {
  ClearOutlined,
  DeleteOutlined,
  RedoOutlined,
  SaveOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { Button, ColorPicker, Space, Tooltip } from "antd";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  loadAnnotations,
  saveAnnotations,
} from "../../services/documentService";

const AnnotationLayer = forwardRef(function AnnotationLayer(
  { width, height, mode, documentId, pageNumber },
  ref,
) {
  const canvasRef = useRef(null);
  const fabricRef = useRef(null);
  const [color, setColor] = useState("#ff0000");
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Initialize Fabric canvas
  useEffect(() => {
    const initFabric = async () => {
      // Dynamically import fabric to avoid SSR issues
      const { fabric } = await import("fabric");

      if (canvasRef.current && !fabricRef.current) {
        fabricRef.current = new fabric.Canvas(canvasRef.current, {
          width: width || 800,
          height: height || 1000,
          selection: mode === "select",
          isDrawingMode: mode === "freehand",
        });

        // Load saved annotations
        const saved = loadAnnotations(documentId);
        if (saved && saved[pageNumber]) {
          fabricRef.current.loadFromJSON(saved[pageNumber], () => {
            fabricRef.current.renderAll();
          });
        }

        // Save state on modifications
        fabricRef.current.on("object:added", saveState);
        fabricRef.current.on("object:modified", saveState);
        fabricRef.current.on("object:removed", saveState);
      }
    };

    initFabric();

    return () => {
      if (fabricRef.current) {
        fabricRef.current.dispose();
        fabricRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);

  // Update canvas dimensions
  useEffect(() => {
    if (fabricRef.current && width && height) {
      fabricRef.current.setDimensions({ width, height });
      fabricRef.current.renderAll();
    }
  }, [width, height]);

  // Update drawing mode based on selected tool
  useEffect(() => {
    if (!fabricRef.current) return;

    const canvas = fabricRef.current;
    canvas.isDrawingMode = mode === "freehand";
    canvas.selection = mode === "select";

    if (mode === "freehand") {
      canvas.freeDrawingBrush.color = color;
      canvas.freeDrawingBrush.width = 3;
    }
  }, [mode, color]);

  const saveState = () => {
    if (!fabricRef.current) return;
    const json = fabricRef.current.toJSON();
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), json]);
    setHistoryIndex((prev) => prev + 1);
  };

  const addRectangle = () => {
    import("fabric").then(({ fabric }) => {
      if (!fabricRef.current) return;
      const rect = new fabric.Rect({
        left: 100,
        top: 100,
        width: 200,
        height: 100,
        fill: "transparent",
        stroke: color,
        strokeWidth: 2,
        cornerColor: color,
      });
      fabricRef.current.add(rect);
      fabricRef.current.setActiveObject(rect);
    });
  };

  const addHighlight = () => {
    import("fabric").then(({ fabric }) => {
      if (!fabricRef.current) return;
      const rect = new fabric.Rect({
        left: 100,
        top: 100,
        width: 200,
        height: 30,
        fill: color,
        opacity: 0.3,
        selectable: true,
      });
      fabricRef.current.add(rect);
      fabricRef.current.setActiveObject(rect);
    });
  };

  const addText = () => {
    import("fabric").then(({ fabric }) => {
      if (!fabricRef.current) return;
      const text = new fabric.IText("Click to edit", {
        left: 100,
        top: 100,
        fontSize: 20,
        fill: color,
      });
      fabricRef.current.add(text);
      fabricRef.current.setActiveObject(text);
    });
  };

  // Handle mode changes to add appropriate objects
  useEffect(() => {
    if (!mode || !fabricRef.current) return;

    switch (mode) {
      case "rectangle": {
        // User clicks canvas to add
        const handleRectClick = (e) => {
          if (e.target) return; // Don't add if clicking existing object
          addRectangle();
        };
        fabricRef.current.on("mouse:down", handleRectClick);
        return () => fabricRef.current?.off("mouse:down", handleRectClick);
      }

      case "highlight": {
        const handleHighlightClick = (e) => {
          if (e.target) return;
          addHighlight();
        };
        fabricRef.current.on("mouse:down", handleHighlightClick);
        return () => fabricRef.current?.off("mouse:down", handleHighlightClick);
      }

      case "text": {
        const handleTextClick = (e) => {
          if (e.target) return;
          addText();
        };
        fabricRef.current.on("mouse:down", handleTextClick);
        return () => fabricRef.current?.off("mouse:down", handleTextClick);
      }

      default:
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, color]);

  const handleUndo = () => {
    if (historyIndex > 0) {
      setHistoryIndex((prev) => prev - 1);
      fabricRef.current?.loadFromJSON(history[historyIndex - 1], () => {
        fabricRef.current?.renderAll();
      });
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      setHistoryIndex((prev) => prev + 1);
      fabricRef.current?.loadFromJSON(history[historyIndex + 1], () => {
        fabricRef.current?.renderAll();
      });
    }
  };

  const handleDelete = () => {
    const activeObjects = fabricRef.current?.getActiveObjects();
    if (activeObjects?.length) {
      activeObjects.forEach((obj) => fabricRef.current?.remove(obj));
      fabricRef.current?.discardActiveObject();
      fabricRef.current?.renderAll();
    }
  };

  const handleClear = () => {
    fabricRef.current?.clear();
  };

  const handleSave = () => {
    if (!fabricRef.current) return;
    const json = fabricRef.current.toJSON();
    const saved = loadAnnotations(documentId) || {};
    saved[pageNumber] = json;
    saveAnnotations(documentId, saved);
  };

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    clear: handleClear,
    save: handleSave,
    undo: handleUndo,
    redo: handleRedo,
    toJSON: () => fabricRef.current?.toJSON(),
    loadFromJSON: (json) => {
      fabricRef.current?.loadFromJSON(json, () => {
        fabricRef.current?.renderAll();
      });
    },
  }));

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        pointerEvents: mode ? "auto" : "none",
      }}
    >
      <canvas ref={canvasRef} />

      {mode && (
        <div
          className="annotation-toolbar"
          style={{
            position: "absolute",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
          }}
        >
          <Space size="small">
            <ColorPicker
              value={color}
              onChange={(c) => setColor(c.toHexString())}
              size="small"
            />

            <Tooltip title="Undo">
              <Button
                type="text"
                icon={<UndoOutlined />}
                onClick={handleUndo}
                disabled={historyIndex <= 0}
              />
            </Tooltip>

            <Tooltip title="Redo">
              <Button
                type="text"
                icon={<RedoOutlined />}
                onClick={handleRedo}
                disabled={historyIndex >= history.length - 1}
              />
            </Tooltip>

            <Tooltip title="Delete selected">
              <Button
                type="text"
                icon={<DeleteOutlined />}
                onClick={handleDelete}
              />
            </Tooltip>

            <Tooltip title="Clear all">
              <Button
                type="text"
                icon={<ClearOutlined />}
                onClick={handleClear}
              />
            </Tooltip>

            <Tooltip title="Save annotations">
              <Button
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleSave}
              >
                Save
              </Button>
            </Tooltip>
          </Space>
        </div>
      )}
    </div>
  );
});

export default AnnotationLayer;
