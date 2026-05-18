import express from "express";
import {
  createDraftBooking,
  findAvailableBuses,
  getBusById,
  normalizePassengerDetails,
  normalizeTripDetails,
  validatePassengerDetails,
  validateTripDetails,
} from "../services/bookingService.js";

const router = express.Router();
const mobileMoneyProviders = [
  { value: "mtn", label: "MTN Mobile Money" },
  { value: "atl", label: "AirtelTigo Money" },
  { value: "vod", label: "Telecel Cash" },
];

async function renderBusStep(res, { tripDetails, errorMessage = null }, statusCode = 400) {
  return res.status(statusCode).render("bookings/bookings", {
    page: "booking",
    pageTitle: "Select a Bus | CampusCommute",
    currentStep: 2,
    step: "bus",
    tripDetails,
    buses: await findAvailableBuses(tripDetails),
    errorMessage,
  });
}

function renderPassengerStep(
  res,
  { tripDetails, selectedBus, passengerDetails = {}, errorMessage = null },
  statusCode = 200,
) {
  return res.status(statusCode).render("bookings/passenger", {
    page: "booking",
    pageTitle: "Passenger Details | CampusCommute",
    currentStep: 3,
    tripDetails,
    selectedBus,
    passengerDetails: {
      fullName: "",
      email: "",
      phone: "",
      studentId: "",
      emergencyContactName: "",
      emergencyContactPhone: "",
      notes: "",
      ...passengerDetails,
    },
    errorMessage,
  });
}

function renderPaymentStep(res, booking, errorMessage = null, statusCode = 200) {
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

router.post("/", async (req, res, next) => {
  try {
    const tripDetails = normalizeTripDetails(req.body);
    const validationError = validateTripDetails(tripDetails);

    if (validationError) {
      return await renderBusStep(res, { tripDetails, errorMessage: validationError });
    }

    const selectedBus = await getBusById({
      busId: req.body.busId,
      ...tripDetails,
    });

    if (!selectedBus) {
      return await renderBusStep(res, {
        tripDetails,
        errorMessage: "Choose one of the available buses to continue.",
      });
    }

    if (selectedBus.isSoldOut) {
      return await renderBusStep(res, {
        tripDetails,
        errorMessage: "That bus is already full. Choose another bus.",
      });
    }

    return renderPassengerStep(res, { tripDetails, selectedBus });
  } catch (error) {
    next(error);
  }
});

router.post("/payment", async (req, res, next) => {
  try {
    const tripDetails = normalizeTripDetails(req.body);
    const tripValidationError = validateTripDetails(tripDetails);

    if (tripValidationError) {
      return await renderBusStep(res, { tripDetails, errorMessage: tripValidationError });
    }

    const selectedBus = await getBusById({
      busId: req.body.busId,
      ...tripDetails,
    });

    if (!selectedBus) {
      return await renderBusStep(res, {
        tripDetails,
        errorMessage: "The selected bus could not be found. Pick the bus again.",
      });
    }

    const passengerDetails = normalizePassengerDetails(req.body);
    const passengerValidationError = validatePassengerDetails(passengerDetails);

    if (passengerValidationError) {
      return renderPassengerStep(
        res,
        {
          tripDetails,
          selectedBus,
          passengerDetails,
          errorMessage: passengerValidationError,
        },
        400,
      );
    }

    const booking = await createDraftBooking({
      tripDetails,
      bus: selectedBus,
      passengerDetails,
    });

    return renderPaymentStep(res, booking);
  } catch (error) {
    next(error);
  }
});

export default router;
