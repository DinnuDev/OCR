import { SafetyOutlined } from "@ant-design/icons";
import { Typography } from "antd";

const { Title, Text } = Typography;

/**
 * AuthHeader — logo icon + page title + subtitle shown at the top of every
 * authentication card.
 *
 * Props:
 *   icon      – React node; defaults to <SafetyOutlined />
 *   title     – string or node
 *   subtitle  – string or node (rendered as secondary Text)
 */
export default function AuthHeader({
  icon = <SafetyOutlined />,
  title,
  subtitle,
}) {
  return (
    <div className="auth-header">
      <div className="auth-logo">{icon}</div>
      {title && (
        <Title level={3} className="auth-u-m0">
          {title}
        </Title>
      )}
      {subtitle && (
        <Text type="secondary" className="auth-u-fs13">
          {subtitle}
        </Text>
      )}
    </div>
  );
}
