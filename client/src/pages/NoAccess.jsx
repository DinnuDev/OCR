import { Button, Result } from "antd";
import { LockOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";

export default function NoAccess() {
  const navigate = useNavigate();
  return (
    <Result
      icon={<LockOutlined style={{ color: "#faad14" }} />}
      title="Access Denied"
      subTitle="You don't have permission to view this page."
      extra={
        <Button type="primary" onClick={() => navigate("/")}>
          Go to Dashboard
        </Button>
      }
    />
  );
}
