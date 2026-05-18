import nodemailer from "nodemailer";

function isReceiptEmailConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS,
  );
}

function extractEmailAddress(value = "") {
  const trimmedValue = String(value).trim();
  const bracketMatch = trimmedValue.match(/<([^>]+)>/u);

  if (bracketMatch?.[1]) {
    return bracketMatch[1].trim().toLowerCase();
  }

  return trimmedValue.includes("@") ? trimmedValue.toLowerCase() : "";
}

function resolveReceiptFromAddress() {
  const configuredFrom = String(process.env.SMTP_FROM ?? "").trim();
  const smtpUser = String(process.env.SMTP_USER ?? "").trim();
  const smtpHost = String(process.env.SMTP_HOST ?? "")
    .trim()
    .toLowerCase();
  const configuredFromAddress = extractEmailAddress(configuredFrom);
  const usesPlaceholderAddress =
    !configuredFromAddress ||
    /yourdomain\.com$/iu.test(configuredFromAddress) ||
    /example\.com$/iu.test(configuredFromAddress);

  if (!configuredFrom) {
    return smtpUser;
  }

  // Gmail rewrites or rejects obviously placeholder sender addresses, so default
  // to the authenticated mailbox when the configured sender is not usable.
  if (smtpHost === "smtp.gmail.com" && usesPlaceholderAddress) {
    return `Nexus Transport <${smtpUser}>`;
  }

  return configuredFrom;
}

function createTransporter() {
  if (!isReceiptEmailConfigured()) {
    return null;
  }

  const smtpHost = String(process.env.SMTP_HOST ?? "")
    .trim()
    .toLowerCase();
  const smtpUser = String(process.env.SMTP_USER ?? "")
    .trim()
    .toLowerCase();

  if (smtpHost === "smtp.gmail.com" || smtpUser.endsWith("@gmail.com")) {
    return nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: String(process.env.SMTP_SECURE ?? "false").toLowerCase() === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function buildReceiptEmailHtml(booking) {
  return `
    <div style="font-family: Arial, sans-serif; color: #00205b; line-height: 1.6;">
      <h1 style="margin-bottom: 8px;">Your Nexus Transport  Booking Receipt</h1>
      <p style="margin-top: 0;">Your payment was successful and your seat has been confirmed.</p>
      <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Passenger</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.passenger.fullName}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Route</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.trip.departure} to ${booking.trip.destination}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Bus</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.bus.name}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Departure time</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.bus.departureTime}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Departure date</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.bus.pickupDate || "Travel date not set"}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Seat number</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.seatNumber}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Amount paid</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.amountLabel}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #d9dee8;">Reference</td>
          <td style="padding: 10px; border: 1px solid #d9dee8;">${booking.paymentReference}</td>
        </tr>
      </table>
      <p style="margin-top: 20px;">Please keep this email as your receipt.</p>
    </div>
  `;
}

function buildReceiptEmailText(booking) {
  return [
    "Your Nexus Transport  booking is confirmed.",
    `Passenger: ${booking.passenger.fullName}`,
    `Route: ${booking.trip.departure} to ${booking.trip.destination}`,
    `Bus: ${booking.bus.name}`,
    `Departure time: ${booking.bus.departureTime}`,
    `Departure date: ${booking.bus.pickupDate || "Travel date not set"}`,
    `Seat number: ${booking.seatNumber}`,
    `Amount paid: ${booking.amountLabel}`,
    `Reference: ${booking.paymentReference}`,
  ].join("\n");
}

async function sendBookingReceiptEmail(booking) {
  const transporter = createTransporter();

  if (!transporter) {
    return {
      skipped: true,
      reason:
        "Receipt email is not configured yet. Add SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.",
    };
  }

  await transporter.sendMail({
    from: resolveReceiptFromAddress(),
    to: booking.passenger.email,
    subject: `Nexus Transport Receipt - Seat ${booking.seatNumber}`,
    text: buildReceiptEmailText(booking),
    html: buildReceiptEmailHtml(booking),
  });

  return {
    skipped: false,
  };
}

export {
  buildReceiptEmailHtml,
  buildReceiptEmailText,
  isReceiptEmailConfigured,
  sendBookingReceiptEmail,
};
