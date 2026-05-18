import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./config/loadEnv.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import passengerRoutes from "./routes/passengerRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { getLocations } from "./services/bookingService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

const featuredRoutes = [
  {
    origin: "Kumasi KNUST Campus",
    destination: "Accra-Madina",
    duration: "3h 30m",
    price: "GHS 180",
    window: "Vacation Saturday",
    seats: "52-seater Bus",
  },
  {
    origin: "Kumasi KNUST Campus",
    destination: "Koforidua",
    duration: "2h 15m",
    price: "GHS 170",
    window: "Weekend departures",
    seats: "52-seater Bus",
  },
  {
    origin: "Accra-Circle",
    destination: "Kumasi KNUST Campus",
    duration: "4h 45m",
    price: "GHS 200",
    window: "Reopening Days",
    seats: "52-seater Bus",
  },
];

const travelSteps = [
  {
    step: "01",
    title: "Pick a route",
    description:
      "Choose your departure point, destination city, and travel date in a few taps.",
  },
  {
    step: "02",
    title: "Select a bus",
    description:
      "Review available buses on that route and continue with the option that fits your schedule.",
  },
  {
    step: "03",
    title: "Add passenger details",
    description:
      "Enter student and emergency contact information so manifests stay accurate and safe.",
  },
  {
    step: "04",
    title: "Pay and confirm",
    description:
      "Complete payment securely online and receive a confirmed seat number instantly.",
  },
];

const serviceStats = [
  { value: "24/7", label: "Booking access and customer care support" },
  { value: "3 min", label: "Average time to reserve a seat" },
  { value: "100%", label: "Convenient , Fast and Reliable" },
];

const faqs = [
  {
    question: "Can students pay online before the day of travel?",
    answer:
      "Yes. The platform is designed for advance online payment so seats are confirmed before departure.",
  },
  {
    question: "Will students be able to choose vacation and reopening trips?",
    answer:
      "Yes. The booking flow is being shaped around both vacation travel and return-to-campus schedules.",
  },
  {
    question: "Will I receive a confirmation after booking?",
    answer:
      "Yes. A confirmation message with your trip details will be sent immediately after booking.",
  },
];

app.set("view engine", "ejs");
app.set("views", [
  path.join(__dirname, "..", "views"),
  path.join(__dirname, "..", "Admin"),
]);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.locals.brandName = "Nexus Transport ";
app.locals.currentYear = new Date().getFullYear();

app.get("/", async (req, res, next) => {
  try {
    res.render("layout/home", {
      page: "home",
      pageTitle: "Transport | Student Transport Booking",
      featuredRoutes,
      travelSteps,
      serviceStats,
      faqs,
      locations: await getLocations(),
    });
  } catch (error) {
    next(error);
  }
});

app.use("/booking", bookingRoutes);
app.use("/passenger", passengerRoutes);
app.use("/payment", paymentRoutes);
app.use("/admin", adminRoutes);

app.get("/contact", (req, res) => {
  res.render("layout/contact", {
    page: "contact",
    pageTitle: "Contact | Transport",
  });
});

app.get("/termsandconditions", (req, res) => {
  res.render("layout/termsandconditions", {
    page: "terms",
    pageTitle: "Terms and Conditions | Transport",
  });
});

export default app;
