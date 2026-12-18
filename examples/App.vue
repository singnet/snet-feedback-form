<script setup lang="ts">
import { FeedbackForm } from "@singnet/feedback-form/vue";
import "@singnet/feedback-form/styles.css";
</script>
<template>
  <FeedbackForm endpoint="/user/message" source="ASI_CHAIN_DOCS" />
</template>
