import { defineApp } from "convex/server";
import { v } from "convex/values";
import twilio from "@convex-dev/twilio/convex.config";

const app = defineApp({
  env: {
    TWILIO_ACCOUNT_SID: v.string(),
    TWILIO_AUTH_TOKEN: v.string(),
  },
});
app.use(twilio, {
  name: "twilio",
  env: {
    TWILIO_ACCOUNT_SID: app.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: app.env.TWILIO_AUTH_TOKEN,
  },
});

export default app;
