<script setup lang="ts">
import { FeedbackForm } from "@snet/feedback-form/vue";
import "@snet/feedback-form/styles.css";
</script>
<template>
  <FeedbackForm endpoint="/user/message" source="ASI_CHAIN_DOCS" />
</template>
