import express from "express";
import {
  attachPaymentReference,
  confirmBookingPayment,
  getBookingById,
  getBookingByReference,
  setBookingPaymentDetails,
} from "../services/bookingService.js";
import {
  initializePayment,
  chargeMobileMoney,
  validateVerifiedPayment,
  verifyPayment,
} from "../services/paymentService.js";
import {
  resendReceiptEmail,
  sendReceiptEmailIfNeeded,
} from "../services/receiptService.js";

const router = express.Router();
const mobileMoneyProviders = [
  { value: "mtn", label: "MTN Mobile Money" },
  { value: "atl", label: "AirtelTigo Money" },
  { value: "vod", label: "Telecel Cash" },
];

function renderPaymentStep(res, booking, errorMessage, statusCode = 200) {
  return res.status(statusCode).render("payments/momo", {
    page: "booking",
    pageTitle: "Payment | CampusCommute",
    currentStep: 4,
    booking,
    mobileMoneyProviders,
    paymentForm: {
      phone: booking?.paymentPhone ?? booking?.passenger?.phone ?? "",
      provider: booking?.paymentProvider ?? "mtn",
    },
    paymentRequest: null,
    errorMessage,
  });
}

function renderPromptStep(res, booking, paymentRequest, errorMessage = null, statusCode = 200) {
  return res.status(statusCode).render("payments/momo", {
    page: "booking",
    pageTitle: "Authorize Mobile Money Payment | CampusCommute",
    currentStep: 4,
    booking,
    mobileMoneyProviders,
    paymentForm: {
      phone: booking?.paymentPhone ?? booking?.passenger?.phone ?? "",
      provider: booking?.paymentProvider ?? "mtn",
    },
    paymentRequest,
    errorMessage,
  });
}

function renderConfirmationStep(
  res,
  booking,
  { receiptNotice = null } = {},
  statusCode = 200,
) {
  return res.status(statusCode).render("payments/momo-auth", {
    page: "booking",
    pageTitle: "Booking Confirmed | CampusCommute",
    currentStep: 5,
    booking,
    receiptNotice,
  });
}

router.post("/initialize", async (req, res, next) => {
  try {
    const booking = await getBookingById(req.body.bookingId);

    if (!booking) {
      return res.redirect("/booking");
    }

    const callbackBaseUrl =
      process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const callbackUrl = `${callbackBaseUrl}/payment/callback?bookingId=${encodeURIComponent(
      booking.id,
    )}`;
    const payment = await initializePayment({ booking, callbackUrl });

    await attachPaymentReference(booking.id, payment.reference, {
      accessCode: payment.accessCode,
      authorizationUrl: payment.authorizationUrl,
      status: "initialized",
      rawPayload: payment,
    });
    return res.redirect(payment.authorizationUrl);
  } catch (error) {
    next(error);
  }
});

router.post("/mobile-money", async (req, res, next) => {
  try {
    const booking = await getBookingById(req.body.bookingId);

    if (!booking) {
      return res.redirect("/booking");
    }

    const phone = String(req.body.phone ?? "").trim();
    const provider = String(req.body.provider ?? "").trim().toLowerCase();
    const providerIsValid = mobileMoneyProviders.some((item) => item.value === provider);

    if (!phone || !providerIsValid) {
      return res.status(400).render("payments/momo", {
        page: "booking",
        pageTitle: "Payment | CampusCommute",
        currentStep: 4,
        booking,
        mobileMoneyProviders,
        paymentForm: {
          phone,
          provider,
        },
        paymentRequest: null,
        errorMessage: "Enter a valid mobile money number and choose the correct provider.",
      });
    }

    const bookingWithPaymentDetails = await setBookingPaymentDetails(booking.id, {
      phone,
      provider,
    });

    const payment = await chargeMobileMoney({
      booking: bookingWithPaymentDetails,
      phone,
      provider,
    });

    await attachPaymentReference(booking.id, payment.reference, {
      channel: "mobile_money",
      mobileMoneyProvider: provider,
      mobileMoneyPhone: phone,
      status: payment.status === "success" ? "success" : "pending",
      gatewayResponse: payment.gatewayResponse,
      rawPayload: payment,
    });

    if (payment.status === "success") {
      const confirmedBooking = await confirmBookingPayment({
        bookingId: booking.id,
        reference: payment.reference,
        paymentChannel: "mobile_money",
      });

      await sendReceiptEmailIfNeeded(confirmedBooking);
      return renderConfirmationStep(res, confirmedBooking);
    }

    return renderPromptStep(
      res,
      (await getBookingById(booking.id)) || bookingWithPaymentDetails,
      payment,
    );
  } catch (error) {
    return renderPaymentStep(
      res,
      (await getBookingById(req.body.bookingId)) || null,
      error.message || "Unable to process payment right now.",
      502,
    );
  }
});

router.get("/callback", async (req, res, next) => {
  try {
    const { bookingId, reference } = req.query;
    const booking =
      (await getBookingById(bookingId)) ?? (await getBookingByReference(reference));

    if (!booking) {
      return res.redirect("/booking");
    }

    if (!reference) {
      return renderPaymentStep(
        res,
        booking,
        "Payment was not completed. You can try the Paystack payment again.",
        400,
      );
    }

    const payment = await verifyPayment(reference);

    if (payment.status !== "success") {
      return renderPaymentStep(
        res,
        booking,
        payment.gatewayResponse ||
          "Payment is still pending or did not succeed. Complete the Paystack payment to continue.",
        400,
      );
    }

    validateVerifiedPayment(booking, payment);

    const confirmedBooking = await confirmBookingPayment({
      bookingId: booking.id,
      reference: payment.reference,
      paidAt: payment.paidAt,
      paymentChannel: payment.channel,
    });

    await sendReceiptEmailIfNeeded(confirmedBooking);
    return renderConfirmationStep(res, confirmedBooking);
  } catch (error) {
    return renderPaymentStep(
      res,
      (await getBookingById(req.query.bookingId)) ??
        (await getBookingByReference(req.query.reference)),
      error.message || "We could not verify your payment yet.",
      502,
    );
  }
});

router.get("/status", async (req, res, next) => {
  try {
    const { bookingId, reference } = req.query;
    const booking =
      (await getBookingById(bookingId)) ?? (await getBookingByReference(reference));

    if (!booking || !reference) {
      return res.status(404).json({
        status: "not_found",
        message: "Booking or payment reference not found.",
      });
    }

    const payment = await verifyPayment(reference);

    if (payment.status === "success") {
      validateVerifiedPayment(booking, payment);

      const confirmedBooking = await confirmBookingPayment({
        bookingId: booking.id,
        reference: payment.reference,
        paidAt: payment.paidAt,
        paymentChannel: payment.channel,
      });

      await sendReceiptEmailIfNeeded(confirmedBooking);
      return res.json({
        status: "success",
        redirectUrl: `/payment/confirmation/${confirmedBooking.id}`,
      });
    }

    if (payment.status === "failed") {
      return res.json({
        status: "failed",
        message: payment.gatewayResponse || "The mobile money transaction failed.",
      });
    }

    return res.json({
      status: "pending",
      message:
        payment.gatewayResponse ||
        "We are still waiting for you to authorize the transaction on your phone.",
    });
  } catch (error) {
    return res.status(502).json({
      status: "error",
      message: error.message || "We could not check your Paystack payment yet.",
    });
  }
});

router.get("/confirmation/:bookingId", async (req, res, next) => {
  try {
    const booking = await getBookingById(req.params.bookingId);

    if (!booking || booking.status !== "confirmed") {
      return res.redirect("/booking");
    }

    const receiptNotice =
      req.query.receiptStatus && req.query.receiptMessage
        ? {
            status: String(req.query.receiptStatus),
            message: String(req.query.receiptMessage),
          }
        : null;

    return renderConfirmationStep(res, booking, { receiptNotice });
  } catch (error) {
    next(error);
  }
});

router.post("/confirmation/:bookingId/resend-receipt", async (req, res, next) => {
  try {
    const booking = await getBookingById(req.params.bookingId);

    if (!booking || booking.status !== "confirmed") {
      return res.redirect("/booking");
    }

    const result = await resendReceiptEmail(booking);
    const params = new URLSearchParams({
      receiptStatus: result.ok ? "sent" : "failed",
      receiptMessage: result.message,
    });

    return res.redirect(`/payment/confirmation/${booking.id}?${params.toString()}`);
  } catch (error) {
    next(error);
  }
});

export default router;
