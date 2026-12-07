# Example app

This app uses the Twilio component.

To run it:

1. Run `npx convex init` to create a deployment.
2. Set your Twilio credentials, since the example requires them to deploy:
   `npx convex env set TWILIO_ACCOUNT_SID ACxxxxx` and
   `npx convex env set TWILIO_AUTH_TOKEN xxxxx`. Set `TWILIO_PHONE_NUMBER` to
   send messages, and `TWILIO_PHONE_NUMBER_SID` to receive them.
3. Run `npm run dev`.
