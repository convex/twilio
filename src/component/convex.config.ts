import { defineComponent } from "convex/server";
import { v } from "convex/values";

export default defineComponent("twilio", {
  env: {
    TWILIO_ACCOUNT_SID: v.optional(v.string()),
    TWILIO_AUTH_TOKEN: v.optional(v.string()),
  },
});
