import { CloseOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Empty, Input, List, Tag, Typography } from "antd";
import { useCallback, useState } from "react";

const { Text } = Typography;

export default function SearchPanel({
  onSearch,
  results = [],
  onResultClick,
  onClose,
}) {
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);

  const handleSearch = useCallback(
    (value) => {
      if (!value.trim()) {
        return;
      }
      setSearching(true);
      onSearch(value);
      setSearching(false);
    },
    [onSearch],
  );

  const handleInputChange = (e) => {
    setSearchText(e.target.value);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      handleSearch(searchText);
    }
    if (e.key === "Escape") {
      onClose();
    }
  };

  const highlightMatch = (text, query) => {
    if (!query) return text;
    const parts = text.split(new RegExp(`(${query})`, "gi"));
    return parts.map((part, i) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <mark key={i} style={{ background: "#ffff00", padding: 0 }}>
          {part}
        </mark>
      ) : (
        part
      ),
    );
  };

  return (
    <div className="search-panel">
      <div style={{ padding: 12, borderBottom: "1px solid #f0f0f0" }}>
        <Input
          placeholder="Search in document..."
          prefix={<SearchOutlined />}
          suffix={
            <Button
              type="text"
              size="small"
              icon={<CloseOutlined />}
              onClick={onClose}
            />
          }
          value={searchText}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onPressEnter={() => handleSearch(searchText)}
          autoFocus
        />
        {results.length > 0 && (
          <Text
            type="secondary"
            style={{ fontSize: 12, marginTop: 8, display: "block" }}
          >
            {results.length} result{results.length !== 1 ? "s" : ""} found
          </Text>
        )}
      </div>

      <div className="search-results">
        {results.length === 0 && searchText && !searching && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No results found"
            style={{ padding: 24 }}
          />
        )}

        {results.length > 0 && (
          <List
            size="small"
            dataSource={results}
            renderItem={(item) => (
              <div
                className="search-result-item"
                onClick={() => onResultClick(item.page)}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 4,
                  }}
                >
                  <Tag color="blue">Page {item.page}</Tag>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {item.matches} match{item.matches !== 1 ? "es" : ""}
                  </Text>
                </div>
                <Text
                  ellipsis={{ rows: 2 }}
                  style={{ fontSize: 13, color: "#333" }}
                >
                  {highlightMatch(item.context || "", searchText)}
                </Text>
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
}
