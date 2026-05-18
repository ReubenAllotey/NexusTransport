import express from "express";
import {
  findAvailableBuses,
  getLocations,
  normalizeTripDetails,
  validateTripDetails,
} from "../services/bookingService.js";

const router = express.Router();

async function renderTripStep(res, overrides = {}, statusCode = 200) {
  return res.status(statusCode).render("bookings/bookings", {
    page: "booking",
    pageTitle: "Book Your Trip | CampusCommute",
    currentStep: 1,
    step: "trip",
    locations: await getLocations(),
    tripDetails: {
      departure: "",
      destination: "",
    },
    errorMessage: null,
    ...overrides,
  });
}

function renderBusStep(res, { tripDetails, buses, errorMessage = null }, statusCode = 200) {
  return res.status(statusCode).render("bookings/bookings", {
    page: "booking",
    pageTitle: "Select a Bus | CampusCommute",
    currentStep: 2,
    step: "bus",
    tripDetails,
    buses,
    errorMessage,
  });
}

router.get("/", async (req, res, next) => {
  try {
    await renderTripStep(res);
  } catch (error) {
    next(error);
  }
});

router.post("/select-bus", async (req, res, next) => {
  try {
    const tripDetails = normalizeTripDetails(req.body);
    const validationError = validateTripDetails(tripDetails);

    if (validationError) {
      return renderTripStep(
        res,
        {
          tripDetails,
          errorMessage: validationError,
        },
        400,
      );
    }

    const buses = await findAvailableBuses(tripDetails);

    return renderBusStep(res, {
      tripDetails,
      buses,
      errorMessage: null,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
