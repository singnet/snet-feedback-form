import { FeedbackForm } from "@singnet/feedback-form/react";
import "@singnet/feedback-form/styles.css";

export default function App() {
  return <FeedbackForm endpoint="/user/message" source="ASI_CHAIN_EXPLORER" />;
}
