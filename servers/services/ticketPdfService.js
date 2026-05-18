import PDFDocument from "pdfkit";

function safeText(value, fallback = "Not available") {
  const normalizedValue = String(value ?? "").trim();
  return normalizedValue || fallback;
}

function drawLabelValue(doc, label, value, x, y, width) {
  doc
    .fillColor("#6b7280")
    .fontSize(9)
    .font("Helvetica-Bold")
    .text(label.toUpperCase(), x, y, { width });

  doc
    .fillColor("#111827")
    .fontSize(12)
    .font("Helvetica")
    .text(value, x, y + 14, { width });
}

async function generateReceiptPdfBuffer(booking) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 40,
      info: {
        Title: `Nexus Transport Ticket ${booking.id}`,
        Author: "Nexus Transport",
        Subject: "Booking Receipt",
      },
    });
    const chunks = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc
      .rect(0, 0, doc.page.width, 120)
      .fill("#00205b");

    doc
      .fillColor("#f8fafc")
      .font("Helvetica-Bold")
      .fontSize(26)
      .text("Nexus Transport", 40, 34)
      .fontSize(14)
      .text("Printable Travel Ticket", 40, 70);

    doc
      .roundedRect(40, 135, doc.page.width - 80, 640, 18)
      .fillAndStroke("#fffdf9", "#dbe4f0");

    doc
      .fillColor("#c8642b")
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("BOOKING CONFIRMED", 62, 165);

    doc
      .fillColor("#111827")
      .font("Helvetica-Bold")
      .fontSize(24)
      .text(safeText(booking.passenger.fullName), 62, 188);

    doc
      .fillColor("#374151")
      .font("Helvetica")
      .fontSize(13)
      .text(
        `${safeText(booking.trip.departure)} to ${safeText(booking.trip.destination)}`,
        62,
        224,
      );

    doc
      .roundedRect(420, 170, 120, 72, 14)
      .fillAndStroke("#eef4ff", "#bfd0ea");

    doc
      .fillColor("#00205b")
      .font("Helvetica-Bold")
      .fontSize(10)
      .text("SEAT", 462, 186, { align: "center", width: 36 })
      .fontSize(26)
      .text(safeText(booking.seatNumber), 444, 202, {
        align: "center",
        width: 72,
      });

    doc
      .moveTo(62, 270)
      .lineTo(doc.page.width - 62, 270)
      .lineWidth(1)
      .strokeColor("#e5e7eb")
      .stroke();

    const leftX = 62;
    const rightX = 312;
    const blockWidth = 180;

    drawLabelValue(doc, "Bus", safeText(booking.bus.name), leftX, 295, blockWidth);
    drawLabelValue(
      doc,
      "Departure time",
      safeText(booking.bus.departureTime),
      rightX,
      295,
      blockWidth,
    );
    drawLabelValue(
      doc,
      "Travel date",
      safeText(booking.bus.pickupDate, "Travel date not set"),
      leftX,
      355,
      blockWidth,
    );
    drawLabelValue(
      doc,
      "Amount paid",
      safeText(booking.amountLabel),
      rightX,
      355,
      blockWidth,
    );
    drawLabelValue(
      doc,
      "Reference",
      safeText(booking.paymentReference),
      leftX,
      415,
      430,
    );
    drawLabelValue(
      doc,
      "Payment channel",
      safeText(booking.paymentChannel, "Paystack"),
      leftX,
      490,
      blockWidth,
    );
    drawLabelValue(
      doc,
      "Passenger phone",
      safeText(booking.passenger.phone),
      rightX,
      490,
      blockWidth,
    );
    drawLabelValue(
      doc,
      "Passenger email",
      safeText(booking.passenger.email),
      leftX,
      550,
      430,
    );

    doc
      .roundedRect(62, 625, doc.page.width - 124, 94, 12)
      .fillAndStroke("#fff4ea", "#f1c8a5");

    doc
      .fillColor("#8a3f14")
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("Travel Note", 78, 645)
      .fillColor("#7c5a43")
      .font("Helvetica")
      .fontSize(11)
      .text(
        "Present this ticket before boarding. Keep your payment reference available, and arrive early enough for manifest verification.",
        78,
        664,
        {
          width: doc.page.width - 156,
          lineGap: 3,
        },
      );

    doc
      .fillColor("#6b7280")
      .font("Helvetica")
      .fontSize(9)
      .text(
        `Ticket ID: ${safeText(booking.id)}  |  Generated on ${new Date().toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })}`,
        40,
        800,
        {
          align: "center",
          width: doc.page.width - 80,
        },
      );

    doc.end();
  });
}

export { generateReceiptPdfBuffer };
