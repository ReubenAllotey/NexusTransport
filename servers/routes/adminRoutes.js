import express from "express";
import {
  createAdminBus,
  getBookingById,
  getAdminDashboardData,
  getLocations,
  listAdminBuses,
  removeAdminBus,
} from "../services/bookingService.js";
import { resendReceiptEmail } from "../services/receiptService.js";

const router = express.Router();

const AUTH_COOKIE_NAME = "cc_admin_auth";
const AUTH_COOKIE_VALUE = "active";
const DEFAULT_ADMIN_EMAIL = "admin@campuscommute.local";
const DEFAULT_ADMIN_PASSWORD = "admin123";

function normalizeText(value = "") {
  return String(value).trim();
}

function parseCookies(req) {
  const cookieHeader = req.headers.cookie;

  if (!cookieHeader) {
    return {};
  }

  return cookieHeader.split(";").reduce((cookies, chunk) => {
    const [name, ...valueParts] = chunk.split("=");
    const key = normalizeText(name);

    if (!key) {
      return cookies;
    }

    cookies[key] = decodeURIComponent(valueParts.join("=") || "");
    return cookies;
  }, {});
}

function isAuthenticated(req) {
  const cookies = parseCookies(req);
  return cookies[AUTH_COOKIE_NAME] === AUTH_COOKIE_VALUE;
}

function getAdminCredentials() {
  const configuredEmail = normalizeText(process.env.ADMIN_EMAIL);
  const configuredPassword = String(process.env.ADMIN_PASSWORD || "").trim();

  return {
    email: (configuredEmail || DEFAULT_ADMIN_EMAIL).toLowerCase(),
    password: configuredPassword || DEFAULT_ADMIN_PASSWORD,
    isUsingDefaultCredentials: !configuredEmail || !configuredPassword,
  };
}

function setAuthCookie(res) {
  res.setHeader(
    "Set-Cookie",
    `${AUTH_COOKIE_NAME}=${AUTH_COOKIE_VALUE}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800`,
  );
}

function clearAuthCookie(res) {
  res.setHeader(
    "Set-Cookie",
    `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

function renderLogin(res, overrides = {}, statusCode = 200) {
  const { isUsingDefaultCredentials } = getAdminCredentials();

  return res.status(statusCode).render("login", {
    page: "admin-login",
    pageTitle: "Admin Login | CampusCommute",
    adminEmail: "",
    errorMessage: null,
    isUsingDefaultCredentials,
    ...overrides,
  });
}

async function renderAdminView(res, view, pageTitle, adminSection) {
  const dashboardData = await getAdminDashboardData();
  const adminBuses = await listAdminBuses();

  return res.render(view, {
    page: `admin-${adminSection}`,
    pageTitle,
    adminSection,
    dashboardData,
    adminBuses,
    adminLocations: await getLocations(),
    adminRouteOptions: Array.from(
      new Set(adminBuses.map((bus) => bus.routeLabel)),
    ).sort((left, right) => left.localeCompare(right)),
  });
}

function requireAuth(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.redirect("/admin/login");
  }

  return next();
}

router.get("/", (req, res) => {
  if (isAuthenticated(req)) {
    return res.redirect("/admin/dashboard");
  }

  return res.redirect("/admin/login");
});

router.get("/login", (req, res) => {
  if (isAuthenticated(req)) {
    return res.redirect("/admin/dashboard");
  }

  return renderLogin(res);
});

router.post("/login", (req, res) => {
  const credentials = getAdminCredentials();
  const email = normalizeText(req.body.email).toLowerCase();
  const password = String(req.body.password || "");

  if (!email || !password) {
    return renderLogin(
      res,
      {
        adminEmail: email,
        errorMessage: "Enter your admin email and password to continue.",
      },
      400,
    );
  }

  if (email !== credentials.email || password !== credentials.password) {
    return renderLogin(
      res,
      {
        adminEmail: email,
        errorMessage: "Those admin credentials do not match the current setup.",
      },
      401,
    );
  }

  setAuthCookie(res);
  return res.redirect("/admin/dashboard");
});

router.post("/logout", (req, res) => {
  clearAuthCookie(res);
  return res.redirect("/admin/login");
});

router.get("/dashboard", requireAuth, async (req, res, next) => {
  try {
    return await renderAdminView(
      res,
      "dashboard",
      "Admin Dashboard | CampusCommute",
      "dashboard",
    );
  } catch (error) {
    next(error);
  }
});

router.get("/bookings", requireAuth, async (req, res, next) => {
  try {
    return await renderAdminView(
      res,
      "bookingManagement",
      "Admin Bookings | CampusCommute",
      "bookings",
    );
  } catch (error) {
    next(error);
  }
});

router.get("/buses", requireAuth, async (req, res, next) => {
  try {
    return await renderAdminView(
      res,
      "busManagement",
      "Admin Bus Management | CampusCommute",
      "buses",
    );
  } catch (error) {
    next(error);
  }
});

router.post("/buses", requireAuth, async (req, res) => {
  try {
    const bus = await createAdminBus(req.body);

    if (req.accepts(["json", "html"]) === "json") {
      return res.status(201).json({ bus });
    }

    return res.redirect("/admin/buses");
  } catch (error) {
    if (req.accepts(["json", "html"]) === "json") {
      return res.status(400).json({
        errorMessage: error.message || "Unable to add the bus right now.",
      });
    }

    return res.status(400).redirect("/admin/buses");
  }
});

router.delete("/buses/:busId", requireAuth, async (req, res) => {
  try {
    const removedBus = await removeAdminBus(req.params.busId);
    return res.json({ removedBus });
  } catch (error) {
    return res.status(404).json({
      errorMessage: error.message || "Unable to remove that bus.",
    });
  }
});

router.post("/bookings/:bookingId/resend-receipt", requireAuth, async (req, res) => {
  const booking = await getBookingById(req.params.bookingId);

  if (!booking) {
    return res.status(404).json({
      ok: false,
      message: "Booking not found.",
    });
  }

  const result = await resendReceiptEmail(booking);
  const statusCode = result.ok ? 200 : result.code === "not_confirmed" ? 400 : 502;

  return res.status(statusCode).json({
    ok: result.ok,
    message: result.message,
    receiptEmailStatus: result.booking?.receiptEmailStatus ?? booking.receiptEmailStatus,
  });
});

export default router;
