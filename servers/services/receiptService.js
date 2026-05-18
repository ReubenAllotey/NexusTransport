import { sendBookingReceiptEmail } from "./emailService.js";
import {
  markReceiptEmailFailed,
  markReceiptEmailSent,
} from "./bookingService.js";

function getReceiptFailureMessage(error) {
  return error?.message || "Unable to send receipt email.";
}

async function deliverBookingReceipt(booking, { force = false } = {}) {
  if (!booking) {
    return {
      ok: false,
      code: "not_found",
      message: "Booking not found.",
    };
  }

  if (booking.status !== "confirmed" || !booking.seatNumber) {
    return {
      ok: false,
      code: "not_confirmed",
      message: "Only confirmed bookings can receive receipt emails.",
      booking,
    };
  }

  if (!force && booking.receiptEmailStatus === "sent") {
    return {
      ok: true,
      code: "already_sent",
      booking,
      message: `Receipt already sent to ${booking.passenger.email}.`,
    };
  }

  try {
    const result = await sendBookingReceiptEmail(booking);

    if (result.skipped) {
      const failedBooking = await markReceiptEmailFailed(booking.id, result.reason);

      return {
        ok: false,
        code: "skipped",
        booking: failedBooking,
        message: result.reason,
      };
    }

    const updatedBooking = await markReceiptEmailSent(booking.id);

    return {
      ok: true,
      code: force ? "resent" : "sent",
      booking: updatedBooking,
      message: `Receipt sent to ${updatedBooking.passenger.email}.`,
    };
  } catch (error) {
    const failureMessage = getReceiptFailureMessage(error);
    const failedBooking = await markReceiptEmailFailed(booking.id, failureMessage);

    return {
      ok: false,
      code: "failed",
      booking: failedBooking,
      message: failureMessage,
    };
  }
}

async function sendReceiptEmailIfNeeded(booking) {
  return deliverBookingReceipt(booking, { force: false });
}

async function resendReceiptEmail(booking) {
  return deliverBookingReceipt(booking, { force: true });
}

export { resendReceiptEmail, sendReceiptEmailIfNeeded };
