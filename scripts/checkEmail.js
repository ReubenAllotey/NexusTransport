import "../servers/config/loadEnv.js";
import nodemailer from "nodemailer";

function extractEmailAddress(value = "") {
  const trimmedValue = String(value).trim();
  const bracketMatch = trimmedValue.match(/<([^>]+)>/u);

  if (bracketMatch?.[1]) {
    return bracketMatch[1].trim().toLowerCase();
  }

  return trimmedValue.includes("@") ? trimmedValue.toLowerCase() : "";
}

function resolveFromAddress() {
  const configuredFrom = String(process.env.SMTP_FROM ?? "").trim();
  const smtpUser = String(process.env.SMTP_USER ?? "").trim();
  const configuredFromAddress = extractEmailAddress(configuredFrom);

  if (
    !configuredFrom ||
    !configuredFromAddress ||
    /yourdomain\.com$/iu.test(configuredFromAddress) ||
    /example\.com$/iu.test(configuredFromAddress)
  ) {
    return `Nexus Transport <${smtpUser}>`;
  }

  return configuredFrom;
}

function createTransporter() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

async function main() {
  const requiredKeys = ["SMTP_USER", "SMTP_PASS"];
  const missingKeys = requiredKeys.filter((key) => !process.env[key]);

  if (missingKeys.length) {
    console.error(`Missing required env vars: ${missingKeys.join(", ")}`);
    process.exit(1);
  }

  const recipient = process.argv[2] || process.env.SMTP_USER;
  const transporter = createTransporter();
  const from = resolveFromAddress();

  console.log(`Testing Gmail SMTP with account: ${process.env.SMTP_USER}`);
  console.log(`Sending test email to: ${recipient}`);
  console.log(`From header: ${from}`);

  await transporter.verify();
  console.log("SMTP verification passed.");

  const info = await transporter.sendMail({
    from,
    to: recipient,
    subject: "Nexus Transport email test",
    text: [
      "This is a direct SMTP test from the Nexus Transport project.",
      "",
      `Time: ${new Date().toISOString()}`,
      "If you received this, Gmail SMTP is working correctly.",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; color: #00205b; line-height: 1.6;">
        <h1 style="margin-bottom: 8px;">Nexus Transport Email Test</h1>
        <p>This is a direct SMTP test from the project.</p>
        <p><strong>Time:</strong> ${new Date().toISOString()}</p>
        <p>If you received this, Gmail SMTP is working correctly.</p>
      </div>
    `,
  });

  console.log(`Email sent successfully. Message ID: ${info.messageId}`);
}

main().catch((error) => {
  console.error("Email test failed.");
  console.error(`Message: ${error?.message || error}`);

  if (error?.code) {
    console.error(`Code: ${error.code}`);
  }

  if (error?.response) {
    console.error(`Response: ${error.response}`);
  }

  process.exit(1);
});
