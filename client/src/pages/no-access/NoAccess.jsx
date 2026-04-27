import { LockOutlined } from "@ant-design/icons";
import { Button, Result } from "antd";
import { useNavigate } from "react-router-dom";
import { NO_ACCESS } from "../../constants/labels";
import { ROUTES } from "../../constants/routes";

export default function NoAccess() {
  const navigate = useNavigate();
  return (
    <Result
      icon={<LockOutlined style={{ color: "#faad14" }} />}
      title={NO_ACCESS.TITLE}
      subTitle={NO_ACCESS.SUBTITLE}
      extra={
        <Button type="primary" onClick={() => navigate(ROUTES.ROOT)}>
          {NO_ACCESS.BACK_BTN}
        </Button>
      }
    />
  );
}
