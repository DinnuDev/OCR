import { Typography } from "antd";

export default function ModalTitle({ icon, iconClass = "", title, subtitle }) {
  return (
    <div className="modal-title-wrapper">
      {icon && (
        <span className={`modal-title-icon${iconClass ? ` ${iconClass}` : ""}`}>
          {icon}
        </span>
      )}
      <span className="modal-title-text">
        {title}
        {subtitle && (
          <Typography.Text
            type="secondary"
            style={{ fontSize: 13, fontWeight: 400, marginLeft: 8 }}
          >
            {subtitle}
          </Typography.Text>
        )}
      </span>
    </div>
  );
}
