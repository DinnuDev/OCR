import {
  FileSearchOutlined,
  PlusOutlined,
  RocketOutlined,
  ThunderboltOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { Button, Card, Typography } from "antd";

const { Title, Text } = Typography;

export default function OnboardingEmpty({ onUpload }) {
  return (
    <Card className="dash-onboarding-card">
      <div className="dash-onboarding-inner">
        <div className="dash-onboarding-icon"><RocketOutlined /></div>
        <Title level={4} className="u-mb-8">Get started with OCR Document System</Title>
        <Text type="secondary" className="u-ui-51">
          Upload PDFs, images, or Office files and extract text instantly using Optical Character Recognition.
        </Text>
        <div className="dash-steps-row">
          {[
            { num: 1, icon: <UploadOutlined />,      title: "Upload",  desc: "Drag and drop your documents"   },
            { num: 2, icon: <ThunderboltOutlined />, title: "Process", desc: "OCR extracts text automatically" },
            { num: 3, icon: <FileSearchOutlined />,  title: "Review",  desc: "View and copy extracted text"    },
          ].map((step) => (
            <div key={step.num} className="dash-step">
              <div className="dash-step-num">{step.num}</div>
              <div className="dash-step-icon">{step.icon}</div>
              <Text strong className="u-d-block">{step.title}</Text>
              <Text type="secondary" className="u-fs-12">{step.desc}</Text>
            </div>
          ))}
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} className="u-mt-36" onClick={onUpload}>
          Upload Your First Document
        </Button>
      </div>
    </Card>
  );
}
