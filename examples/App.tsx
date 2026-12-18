import { FeedbackForm } from "@snet/feedback-form/react";
import "@snet/feedback-form/styles.css";

export default function App() {
  return <FeedbackForm endpoint="/user/message" source="ASI_CHAIN_EXPLORER" />;
}
