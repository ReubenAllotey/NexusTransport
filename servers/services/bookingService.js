import { getSupabase } from "../db/index.js";

const MAX_SEAT_NUMBER = 52;

const defaultAdminBuses = [
  {
    name: "Circle Campus Express",
    type: "Standard",
    departure: "Accra-Circle",
    destination: "Kumasi KNUST Campus",
    departureTime: "06:45 AM",
    pickupDate: "Every travel day",
    price: 200,
    totalSeats: 52,
  },
];

let defaultBusesEnsured = false;
let cachedLocations = [
  "Kumasi KNUST Campus",
  "Accra-Madina",
  "Accra-Circle",
  "Koforidua",
  "Tema",
];

function createBookingId() {
  return `BK-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function createBusId() {
  return `BUS-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

function normalizeText(value = "") {
  return String(value).trim();
}

function createTripKey({ departure, destination, busId }) {
  return [departure, destination, busId].join("|");
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

function normalizeTripDetails(payload = {}) {
  return {
    departure: normalizeText(payload.departure),
    destination: normalizeText(payload.destination),
  };
}

function validateTripDetails(tripDetails) {
  if (!tripDetails.departure || !tripDetails.destination) {
    return "Select your departure point and destination to continue.";
  }

  if (tripDetails.departure === tripDetails.destination) {
    return "Departure and destination cannot be the same.";
  }

  return null;
}

function normalizePassengerDetails(payload = {}) {
  return {
    fullName: normalizeText(payload.fullName),
    email: normalizeText(payload.email).toLowerCase(),
    phone: normalizeText(payload.phone),
    studentId: normalizeText(payload.studentId),
    emergencyContactName: normalizeText(payload.emergencyContactName),
    emergencyContactPhone: normalizeText(payload.emergencyContactPhone),
    notes: normalizeText(payload.notes),
  };
}

function validatePassengerDetails(passengerDetails) {
  if (
    !passengerDetails.fullName ||
    !passengerDetails.email ||
    !passengerDetails.phone
  ) {
    return "Enter the passenger's full name, email address, and phone number.";
  }

  if (
    !passengerDetails.emergencyContactName ||
    !passengerDetails.emergencyContactPhone
  ) {
    return "Add an emergency contact name and phone number before payment.";
  }

  return null;
}

function normalizeAdminBusPayload(payload = {}) {
  return {
    name: normalizeText(payload.name),
    type: normalizeText(payload.type) || "Standard",
    departure: normalizeText(payload.from),
    destination: normalizeText(payload.to),
    departureTime: normalizeText(payload.departureTime),
    pickupDate: normalizeText(payload.pickupDate),
    price: Number(payload.price),
    totalSeats: Number(payload.totalSeats),
  };
}

function validateAdminBusPayload(busDetails) {
  if (
    !busDetails.name ||
    !busDetails.type ||
    !busDetails.departure ||
    !busDetails.destination ||
    !busDetails.departureTime ||
    !busDetails.pickupDate
  ) {
    return "Fill in all bus details before adding the bus.";
  }

  if (busDetails.departure === busDetails.destination) {
    return "Departure and destination cannot be the same for a bus route.";
  }

  if (!Number.isFinite(busDetails.price) || busDetails.price < 0) {
    return "Enter a valid price for the bus.";
  }

  if (!Number.isFinite(busDetails.totalSeats) || busDetails.totalSeats < 1) {
    return "Enter a valid total number of seats.";
  }

  return null;
}

function isIsoDateString(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function getBusDateFields(pickupDate) {
  const normalizedPickupDate = normalizeText(pickupDate);

  if (!normalizedPickupDate) {
    return {
      departureDate: null,
      serviceNote: "Scheduled trip",
      pickupDateLabel: "Not set",
    };
  }

  if (isIsoDateString(normalizedPickupDate)) {
    return {
      departureDate: normalizedPickupDate,
      serviceNote: "Scheduled trip",
      pickupDateLabel: normalizedPickupDate,
    };
  }

  return {
    departureDate: null,
    serviceNote: normalizedPickupDate,
    pickupDateLabel: normalizedPickupDate,
  };
}

function buildBusFeatures(bus) {
  return [
    bus.type,
    `${Math.round(bus.capacity)}-seat coach`,
    `Pickup ${bus.pickupDate}`,
  ];
}

function mapBusRow(row) {
  const bookedSeats = Number(row.booked_seats ?? 0);
  const capacity = Number(row.capacity);
  const price = Number(row.price_amount);
  const departure = row.departure_name;
  const destination = row.destination_name;
  const pickupDate = row.departure_date || row.service_note || "Not set";

  return {
    id: row.id,
    routeId: Number(row.route_id),
    name: row.name,
    type: row.bus_type,
    departure,
    destination,
    routeLabel: `${departure} to ${destination}`,
    departureTime: row.departure_time,
    pickupDate,
    duration: row.duration_label || "Scheduled trip",
    pickup: row.pickup_label || departure,
    price,
    capacity,
    features: buildBusFeatures({
      type: row.bus_type,
      capacity,
      pickupDate,
    }),
    createdAt: row.created_at,
    bookedSeats,
    seatsRemaining: Math.max(0, capacity - bookedSeats),
    isSoldOut: bookedSeats >= capacity,
    priceLabel: formatCurrency(price),
  };
}

function mapBookingRow(row) {
  if (!row) {
    return null;
  }

  const departure = row.trip_departure_snapshot || row.departure_name;
  const destination = row.trip_destination_snapshot || row.destination_name;
  const busName = row.bus_name_snapshot || row.bus_name;
  const departureTime =
    row.bus_departure_time_snapshot || row.bus_departure_time || row.departure_time;
  const pickupDate =
    row.bus_departure_date_snapshot ||
    row.bus_departure_date ||
    row.departure_date ||
    row.bus_service_note ||
    row.service_note;
  const seatNumber = row.seat_number === null ? null : Number(row.seat_number);
  const amount = Number(row.amount);

  return {
    id: row.id,
    status: row.booking_status,
    paymentStatus: row.payment_status,
    seatNumber,
    receiptEmailStatus: row.receipt_email_status,
    receiptEmailSentAt: row.receipt_email_sent_at,
    receiptEmailError: row.receipt_email_error,
    createdAt: row.created_at,
    trip: {
      departure,
      destination,
      tripKey: createTripKey({
        departure,
        destination,
        busId: row.bus_id,
      }),
    },
    bus: {
      id: row.bus_id,
      routeId: Number(row.route_id),
      name: busName,
      type: row.bus_type,
      departure,
      destination,
      routeLabel: `${departure} to ${destination}`,
      departureTime,
      pickupDate,
      duration: row.duration_label || "Scheduled trip",
      pickup: row.pickup_label || departure,
      price: Number(row.bus_price_amount),
      capacity: Number(row.capacity),
      features: buildBusFeatures({
        type: row.bus_type,
        capacity: Number(row.capacity),
        pickupDate: pickupDate || "Not set",
      }),
      priceLabel: formatCurrency(row.bus_price_amount),
    },
    passenger: {
      id: Number(row.passenger_id),
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      studentId: row.student_id || "",
      emergencyContactName: row.emergency_contact_name,
      emergencyContactPhone: row.emergency_contact_phone,
      notes: row.notes || "",
    },
    amount,
    amountLabel: formatCurrency(amount),
    currency: row.currency,
    paymentReference: row.payment_reference,
    paymentChannel: row.payment_channel,
    paymentPhone: row.payment_phone,
    paymentProvider: row.payment_provider,
    paidAt: row.paid_at,
  };
}

function uniqueValues(values) {
  return Array.from(
    new Set(
      values.filter(
        (value) => value !== null && value !== undefined && value !== "",
      ),
    ),
  );
}

function throwIfError(error, fallbackMessage) {
  if (error) {
    const causeMessage = error?.cause?.message
      ? ` Caused by: ${error.cause.message}`
      : "";
    throw new Error((error.message || fallbackMessage) + causeMessage);
  }
}

function isUniqueViolation(error) {
  return error?.code === "23505";
}

function createRouteCode(departure, destination) {
  return `${departure}-${destination}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function getOrCreateLocationId(name) {
  const trimmedName = normalizeText(name);
  const { data, error } = await getSupabase()
    .from("locations")
    .upsert({ name: trimmedName }, { onConflict: "name" })
    .select("id")
    .single();

  throwIfError(error, "Unable to save the location.");
  return Number(data.id);
}

async function findLocationIdByName(name) {
  const trimmedName = normalizeText(name);

  if (!trimmedName) {
    return null;
  }

  const { data, error } = await getSupabase()
    .from("locations")
    .select("id")
    .eq("name", trimmedName)
    .maybeSingle();

  throwIfError(error, "Unable to load the selected location.");
  return data ? Number(data.id) : null;
}

async function getOrCreateRoute({ departure, destination }) {
  const departureLocationId = await getOrCreateLocationId(departure);
  const destinationLocationId = await getOrCreateLocationId(destination);
  const routeCode = createRouteCode(departure, destination);

  const { data, error } = await getSupabase()
    .from("routes")
    .upsert(
      {
        departure_location_id: departureLocationId,
        destination_location_id: destinationLocationId,
        code: routeCode,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "departure_location_id,destination_location_id",
      },
    )
    .select("id, departure_location_id, destination_location_id")
    .single();

  throwIfError(error, "Unable to save the travel route.");

  return {
    routeId: Number(data.id),
    departureLocationId: Number(data.departure_location_id),
    destinationLocationId: Number(data.destination_location_id),
  };
}

async function findRouteByLocations({ departure, destination }) {
  const departureLocationId = await findLocationIdByName(departure);
  const destinationLocationId = await findLocationIdByName(destination);

  if (!departureLocationId || !destinationLocationId) {
    return null;
  }

  const { data, error } = await getSupabase()
    .from("routes")
    .select("id, departure_location_id, destination_location_id")
    .eq("departure_location_id", departureLocationId)
    .eq("destination_location_id", destinationLocationId)
    .eq("is_active", true)
    .maybeSingle();

  throwIfError(error, "Unable to load the route details.");

  if (!data) {
    return null;
  }

  return {
    routeId: Number(data.id),
    departureLocationId: Number(data.departure_location_id),
    destinationLocationId: Number(data.destination_location_id),
  };
}

async function fetchLocationNameMap(locationIds) {
  if (!locationIds.length) {
    return new Map();
  }

  const { data, error } = await getSupabase()
    .from("locations")
    .select("id, name")
    .in("id", locationIds);

  throwIfError(error, "Unable to load locations.");

  return new Map((data ?? []).map((row) => [Number(row.id), row.name]));
}

async function fetchRouteRows(routeIds) {
  if (!routeIds.length) {
    return [];
  }

  const { data, error } = await getSupabase()
    .from("routes")
    .select("id, departure_location_id, destination_location_id, code, is_active")
    .in("id", routeIds);

  throwIfError(error, "Unable to load routes.");
  return data ?? [];
}

async function fetchBookedSeatCountByBusId(busIds) {
  if (!busIds.length) {
    return new Map();
  }

  const { data, error } = await getSupabase()
    .from("bookings")
    .select("bus_id")
    .in("bus_id", busIds)
    .eq("booking_status", "confirmed");

  throwIfError(error, "Unable to load booking totals.");

  const counts = new Map();

  for (const row of data ?? []) {
    const busId = row.bus_id;
    counts.set(busId, (counts.get(busId) ?? 0) + 1);
  }

  return counts;
}

async function hydrateBusRows(busRows) {
  if (!busRows.length) {
    return [];
  }

  const routeRows = await fetchRouteRows(
    uniqueValues(busRows.map((row) => Number(row.route_id))),
  );
  const routeById = new Map(routeRows.map((route) => [Number(route.id), route]));
  const locationNameById = await fetchLocationNameMap(
    uniqueValues(
      routeRows.flatMap((route) => [
        Number(route.departure_location_id),
        Number(route.destination_location_id),
      ]),
    ),
  );
  const bookedSeatCountByBusId = await fetchBookedSeatCountByBusId(
    uniqueValues(busRows.map((row) => row.id)),
  );

  return busRows.map((row) => {
    const route = routeById.get(Number(row.route_id));

    return {
      ...row,
      departure_name: route
        ? locationNameById.get(Number(route.departure_location_id)) || ""
        : "",
      destination_name: route
        ? locationNameById.get(Number(route.destination_location_id)) || ""
        : "",
      booked_seats: bookedSeatCountByBusId.get(row.id) ?? 0,
    };
  });
}

async function fetchBusRowsByIds(busIds) {
  if (!busIds.length) {
    return [];
  }

  const { data, error } = await getSupabase()
    .from("buses")
    .select(
      [
        "id",
        "route_id",
        "name",
        "bus_type",
        "capacity",
        "price_amount",
        "currency",
        "pickup_label",
        "departure_time",
        "departure_date",
        "duration_label",
        "created_at",
        "service_note",
        "status",
        "deleted_at",
      ].join(", "),
    )
    .in("id", busIds);

  throwIfError(error, "Unable to load buses.");
  return hydrateBusRows(data ?? []);
}

async function fetchPassengerRowsByIds(passengerIds) {
  if (!passengerIds.length) {
    return [];
  }

  const { data, error } = await getSupabase()
    .from("passengers")
    .select(
      [
        "id",
        "full_name",
        "email",
        "phone",
        "student_id",
        "emergency_contact_name",
        "emergency_contact_phone",
        "notes",
      ].join(", "),
    )
    .in("id", passengerIds);

  throwIfError(error, "Unable to load passengers.");
  return data ?? [];
}

async function fetchBookingRows(filters = {}) {
  const supabase = getSupabase();

  if (filters.bookingId) {
    const { data, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", filters.bookingId)
      .maybeSingle();

    throwIfError(error, "Unable to load the booking.");
    return data ? [data] : [];
  }

  if (filters.reference) {
    const { data, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("payment_reference", filters.reference)
      .maybeSingle();

    throwIfError(error, "Unable to load the booking payment.");
    return data ? [data] : [];
  }

  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .order("created_at", { ascending: false });

  throwIfError(error, "Unable to load bookings.");
  return data ?? [];
}

async function hydrateBookingRows(bookingRows) {
  if (!bookingRows.length) {
    return [];
  }

  const [passengerRows, busRows] = await Promise.all([
    fetchPassengerRowsByIds(
      uniqueValues(bookingRows.map((row) => Number(row.passenger_id))),
    ),
    fetchBusRowsByIds(uniqueValues(bookingRows.map((row) => row.bus_id))),
  ]);

  const passengerById = new Map(
    passengerRows.map((row) => [Number(row.id), row]),
  );
  const busById = new Map(busRows.map((row) => [row.id, row]));

  return bookingRows.map((row) => {
    const passenger = passengerById.get(Number(row.passenger_id));
    const bus = busById.get(row.bus_id);

    return mapBookingRow({
      ...row,
      full_name: passenger?.full_name ?? "",
      email: passenger?.email ?? "",
      phone: passenger?.phone ?? "",
      student_id: passenger?.student_id ?? "",
      emergency_contact_name: passenger?.emergency_contact_name ?? "",
      emergency_contact_phone: passenger?.emergency_contact_phone ?? "",
      notes: passenger?.notes ?? "",
      route_id: row.route_id ?? bus?.route_id ?? null,
      bus_type: bus?.bus_type ?? "",
      capacity: bus?.capacity ?? 0,
      bus_price_amount: bus?.price_amount ?? 0,
      pickup_label: bus?.pickup_label ?? "",
      bus_departure_time: bus?.departure_time ?? "",
      bus_departure_date: bus?.departure_date ?? null,
      bus_service_note: bus?.service_note ?? "",
      duration_label: bus?.duration_label ?? "",
      bus_name: bus?.name ?? "",
      departure_name: bus?.departure_name ?? "",
      destination_name: bus?.destination_name ?? "",
    });
  });
}

async function getNextAvailableSeatNumber(busId, capacity) {
  const { data, error } = await getSupabase()
    .from("bookings")
    .select("seat_number")
    .eq("bus_id", busId)
    .eq("booking_status", "confirmed")
    .not("seat_number", "is", null)
    .order("seat_number", { ascending: true });

  throwIfError(error, "Unable to calculate the next seat number.");

  const usedSeats = new Set(
    (data ?? [])
      .map((row) => Number(row.seat_number))
      .filter((seatNumber) => Number.isFinite(seatNumber) && seatNumber > 0),
  );

  for (let seatNumber = 1; seatNumber <= capacity; seatNumber += 1) {
    if (!usedSeats.has(seatNumber)) {
      return seatNumber;
    }
  }

  return null;
}

async function ensureDefaultBuses() {
  if (defaultBusesEnsured) {
    return;
  }

  const { count, error } = await getSupabase()
    .from("buses")
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null);

  throwIfError(error, "Unable to inspect the bus inventory.");

  if ((count ?? 0) > 0) {
    defaultBusesEnsured = true;
    return;
  }

  for (const bus of defaultAdminBuses) {
    await createAdminBus({
      name: bus.name,
      type: bus.type,
      from: bus.departure,
      to: bus.destination,
      departureTime: bus.departureTime,
      pickupDate: bus.pickupDate,
      price: String(bus.price),
      totalSeats: String(bus.totalSeats),
    });
  }

  defaultBusesEnsured = true;
}

async function getLocations() {
  try {
    const { data, error } = await getSupabase()
      .from("locations")
      .select("name")
      .order("name", { ascending: true });

    throwIfError(error, "Unable to load locations.");
    const locations = (data ?? []).map((row) => row.name).filter(Boolean);

    if (locations.length) {
      cachedLocations = locations;
    }

    return locations.length ? locations : cachedLocations;
  } catch (error) {
    if (cachedLocations.length) {
      console.warn(
        `[bookingService] Falling back to cached locations after Supabase fetch failure: ${error.message || error}`,
      );
      return cachedLocations;
    }

    throw error;
  }
}

async function listAdminBuses() {
  await ensureDefaultBuses();

  const { data, error } = await getSupabase()
    .from("buses")
    .select(
      [
        "id",
        "route_id",
        "name",
        "bus_type",
        "capacity",
        "price_amount",
        "currency",
        "pickup_label",
        "departure_time",
        "departure_date",
        "duration_label",
        "created_at",
        "service_note",
        "status",
        "deleted_at",
      ].join(", "),
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  throwIfError(error, "Unable to load buses.");

  const hydratedRows = await hydrateBusRows(data ?? []);
  return hydratedRows.map(mapBusRow);
}

async function findAvailableBuses(tripDetails) {
  await ensureDefaultBuses();

  const route = await findRouteByLocations(tripDetails);

  if (!route) {
    return [];
  }

  const { data, error } = await getSupabase()
    .from("buses")
    .select(
      [
        "id",
        "route_id",
        "name",
        "bus_type",
        "capacity",
        "price_amount",
        "currency",
        "pickup_label",
        "departure_time",
        "departure_date",
        "duration_label",
        "created_at",
        "service_note",
        "status",
        "deleted_at",
      ].join(", "),
    )
    .eq("route_id", route.routeId)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  throwIfError(error, "Unable to load available buses.");

  const hydratedRows = await hydrateBusRows(data ?? []);
  return hydratedRows.map(mapBusRow);
}

async function getBusById({ busId, departure, destination }) {
  if (!busId || !departure || !destination) {
    return null;
  }

  const buses = await findAvailableBuses({ departure, destination });
  return buses.find((bus) => bus.id === busId) ?? null;
}

async function createAdminBus(payload) {
  const busDetails = normalizeAdminBusPayload(payload);
  const validationError = validateAdminBusPayload(busDetails);

  if (validationError) {
    throw new Error(validationError);
  }

  const { routeId } = await getOrCreateRoute({
    departure: busDetails.departure,
    destination: busDetails.destination,
  });
  const busId = createBusId();
  const { departureDate, serviceNote } = getBusDateFields(busDetails.pickupDate);
  const { error } = await getSupabase().from("buses").insert({
    id: busId,
    route_id: routeId,
    name: busDetails.name,
    bus_type: busDetails.type,
    capacity: Math.round(busDetails.totalSeats),
    price_amount: busDetails.price,
    currency: "GHS",
    pickup_label: busDetails.departure,
    departure_time: busDetails.departureTime,
    departure_date: departureDate,
    service_note: serviceNote,
    duration_label: "Scheduled trip",
    status: "active",
  });

  throwIfError(error, "Unable to create the bus.");
  defaultBusesEnsured = true;

  return getBusById({
    busId,
    departure: busDetails.departure,
    destination: busDetails.destination,
  });
}

async function removeAdminBus(busId) {
  const { data, error } = await getSupabase()
    .from("buses")
    .update({
      status: "inactive",
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", busId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  throwIfError(error, "Unable to remove the bus.");

  if (!data) {
    throw new Error("Bus not found.");
  }

  return { id: busId };
}

async function createDraftBooking({ tripDetails, bus, passengerDetails }) {
  const { data: passengerRow, error: passengerError } = await getSupabase()
    .from("passengers")
    .insert({
      full_name: passengerDetails.fullName,
      email: passengerDetails.email,
      phone: passengerDetails.phone,
      student_id: passengerDetails.studentId || null,
      emergency_contact_name: passengerDetails.emergencyContactName,
      emergency_contact_phone: passengerDetails.emergencyContactPhone,
      notes: passengerDetails.notes || null,
    })
    .select("id")
    .single();

  throwIfError(passengerError, "Unable to save the passenger details.");

  const bookingId = createBookingId();
  const routeId =
    bus.routeId ??
    (await getOrCreateRoute({
      departure: tripDetails.departure,
      destination: tripDetails.destination,
    })).routeId;
  const { error: bookingError } = await getSupabase().from("bookings").insert({
    id: bookingId,
    bus_id: bus.id,
    passenger_id: passengerRow.id,
    route_id: routeId,
    booking_status: "awaiting_payment",
    payment_status: "pending",
    amount: bus.price,
    currency: "GHS",
    trip_departure_snapshot: tripDetails.departure,
    trip_destination_snapshot: tripDetails.destination,
    bus_name_snapshot: bus.name,
    bus_departure_time_snapshot: bus.departureTime,
    bus_departure_date_snapshot: bus.pickupDate || null,
  });

  if (bookingError) {
    await getSupabase()
      .from("passengers")
      .delete()
      .eq("id", passengerRow.id);
    throw new Error(bookingError.message || "Unable to create the booking.");
  }

  return getBookingById(bookingId);
}

async function getBookingById(bookingId) {
  const rows = await fetchBookingRows({ bookingId });
  const [booking] = await hydrateBookingRows(rows);
  return booking ?? null;
}

async function getBookingByReference(reference) {
  const rows = await fetchBookingRows({ reference });
  const [booking] = await hydrateBookingRows(rows);
  return booking ?? null;
}

async function setBookingPaymentDetails(bookingId, { phone, provider }) {
  const { error } = await getSupabase()
    .from("bookings")
    .update({
      payment_phone: phone || null,
      payment_provider: provider || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", bookingId);

  throwIfError(error, "Unable to update payment details.");
  return getBookingById(bookingId);
}

async function attachPaymentReference(bookingId, reference, details = {}) {
  const booking = await getBookingById(bookingId);

  if (!booking) {
    throw new Error("Booking not found.");
  }

  const { error: bookingError } = await getSupabase()
    .from("bookings")
    .update({
      payment_reference: reference,
      updated_at: new Date().toISOString(),
    })
    .eq("id", bookingId);

  throwIfError(bookingError, "Unable to save the payment reference.");

  const { error: transactionError } = await getSupabase()
    .from("payment_transactions")
    .upsert(
      {
        booking_id: bookingId,
        provider: "paystack",
        reference,
        access_code: details.accessCode ?? null,
        authorization_url: details.authorizationUrl ?? null,
        channel: details.channel ?? null,
        mobile_money_provider:
          details.mobileMoneyProvider ?? booking.paymentProvider ?? null,
        mobile_money_phone:
          details.mobileMoneyPhone ?? booking.paymentPhone ?? null,
        status: details.status ?? "pending",
        amount_minor: Math.round(Number(booking.amount) * 100),
        currency: booking.currency,
        gateway_response: details.gatewayResponse ?? null,
        raw_payload: details.rawPayload ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "reference" },
    );

  throwIfError(transactionError, "Unable to save the payment transaction.");
  return getBookingById(bookingId);
}

async function confirmBookingPayment({
  bookingId,
  reference,
  paidAt,
  paymentChannel,
}) {
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const booking = await getBookingById(bookingId);

    if (!booking) {
      throw new Error("Booking not found.");
    }

    if (booking.status === "confirmed" && booking.seatNumber) {
      return booking;
    }

    const seatNumber = await getNextAvailableSeatNumber(
      booking.bus.id,
      booking.bus.capacity,
    );

    if (!seatNumber) {
      throw new Error("This bus is fully booked. No seat is available to assign.");
    }

    const confirmedAt = paidAt ?? new Date().toISOString();
    const { error: bookingError } = await getSupabase()
      .from("bookings")
      .update({
        booking_status: "confirmed",
        payment_status: "paid",
        payment_reference: reference ?? booking.paymentReference ?? null,
        payment_channel: paymentChannel ?? booking.paymentChannel ?? null,
        paid_at: confirmedAt,
        seat_number: seatNumber,
        updated_at: new Date().toISOString(),
      })
      .eq("id", bookingId);

    if (bookingError) {
      if (isUniqueViolation(bookingError)) {
        continue;
      }

      throw new Error(bookingError.message || "Unable to confirm the booking.");
    }

    const paymentReference = reference ?? booking.paymentReference;

    if (paymentReference) {
      const { error: transactionError } = await getSupabase()
        .from("payment_transactions")
        .upsert(
          {
            booking_id: bookingId,
            provider: "paystack",
            reference: paymentReference,
            channel: paymentChannel ?? booking.paymentChannel ?? null,
            mobile_money_provider: booking.paymentProvider ?? null,
            mobile_money_phone: booking.paymentPhone ?? null,
            status: "success",
            amount_minor: Math.round(Number(booking.amount) * 100),
            currency: booking.currency,
            provider_paid_at: confirmedAt,
            verified_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "reference" },
        );

      throwIfError(transactionError, "Unable to update the payment record.");
    }

    return getBookingById(bookingId);
  }

  throw new Error(
    "Unable to assign a seat after multiple attempts. Please retry the payment confirmation.",
  );
}

async function markReceiptEmailSent(bookingId) {
  const booking = await getBookingById(bookingId);

  if (!booking) {
    throw new Error("Booking not found.");
  }

  const sentAt = new Date().toISOString();
  const { error: bookingError } = await getSupabase()
    .from("bookings")
    .update({
      receipt_email_status: "sent",
      receipt_email_sent_at: sentAt,
      receipt_email_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", bookingId);

  throwIfError(bookingError, "Unable to mark the receipt email as sent.");

  const { error: receiptError } = await getSupabase()
    .from("receipt_emails")
    .insert({
      booking_id: bookingId,
      recipient_email: booking.passenger.email,
      sender_email:
        process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@example.com",
      subject: `Nexus Transport Receipt - Seat ${booking.seatNumber}`,
      delivery_status: "sent",
      sent_at: sentAt,
    });

  throwIfError(receiptError, "Unable to log the sent receipt email.");
  return getBookingById(bookingId);
}

async function markReceiptEmailFailed(bookingId, errorMessage) {
  const booking = await getBookingById(bookingId);

  if (!booking) {
    throw new Error("Booking not found.");
  }

  const { error: bookingError } = await getSupabase()
    .from("bookings")
    .update({
      receipt_email_status: "failed",
      receipt_email_error: errorMessage,
      updated_at: new Date().toISOString(),
    })
    .eq("id", bookingId);

  throwIfError(bookingError, "Unable to mark the receipt email as failed.");

  const { error: receiptError } = await getSupabase()
    .from("receipt_emails")
    .insert({
      booking_id: bookingId,
      recipient_email: booking.passenger.email,
      sender_email:
        process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@example.com",
      subject: `Nexus Transport Receipt - Seat ${booking.seatNumber ?? "Pending"}`,
      delivery_status: "failed",
      failure_reason: errorMessage,
    });

  throwIfError(receiptError, "Unable to log the failed receipt email.");
  return getBookingById(bookingId);
}

async function listBookings() {
  const rows = await fetchBookingRows();
  return hydrateBookingRows(rows);
}

async function getAdminDashboardData() {
  const allBookings = await listBookings();
  const adminBuses = await listAdminBuses();
  const confirmedBookings = allBookings.filter(
    (booking) => booking.status === "confirmed",
  );
  const pendingBookings = allBookings.filter(
    (booking) => booking.paymentStatus !== "paid",
  );
  const totalRevenue = confirmedBookings.reduce(
    (sum, booking) => sum + booking.amount,
    0,
  );
  const routePerformanceMap = new Map();

  for (const bus of adminBuses) {
    if (!routePerformanceMap.has(bus.routeLabel)) {
      routePerformanceMap.set(bus.routeLabel, {
        code: bus.routeLabel.toLowerCase().replace(/\s+/g, "-"),
        label: bus.routeLabel,
        bookings: 0,
        confirmedBookings: 0,
        revenue: 0,
      });
    }
  }

  for (const booking of allBookings) {
    const routeLabel = `${booking.trip.departure} to ${booking.trip.destination}`;

    if (!routePerformanceMap.has(routeLabel)) {
      routePerformanceMap.set(routeLabel, {
        code: routeLabel.toLowerCase().replace(/\s+/g, "-"),
        label: routeLabel,
        bookings: 0,
        confirmedBookings: 0,
        revenue: 0,
      });
    }

    const routeStats = routePerformanceMap.get(routeLabel);

    if (!routeStats) {
      continue;
    }

    routeStats.bookings += 1;

    if (booking.status === "confirmed") {
      routeStats.confirmedBookings += 1;
      routeStats.revenue += booking.amount;
    }
  }

  const routePerformance = Array.from(routePerformanceMap.values())
    .map((route) => ({
      ...route,
      revenueLabel: formatCurrency(route.revenue),
    }))
    .sort((left, right) => {
      if (right.confirmedBookings !== left.confirmedBookings) {
        return right.confirmedBookings - left.confirmedBookings;
      }

      return right.bookings - left.bookings;
    });

  const busInventory = adminBuses.map((bus) => ({
    id: bus.id,
    label: bus.routeLabel,
    busName: bus.name,
    busType: bus.type,
    duration: bus.duration,
    pickup: bus.pickup,
    pickupDate: bus.pickupDate,
    departureTime: bus.departureTime,
    scheduledBuses: 1,
    startingPrice: bus.priceLabel,
    bookedSeats: bus.bookedSeats,
    totalSeats: bus.capacity,
    occupancyRate: bus.capacity
      ? Math.round((bus.bookedSeats / bus.capacity) * 100)
      : 0,
  }));

  const totalBuses = adminBuses.length;
  const totalBookedSeats = adminBuses.reduce(
    (sum, bus) => sum + bus.bookedSeats,
    0,
  );
  const totalSeatCapacity = adminBuses.reduce(
    (sum, bus) => sum + bus.capacity,
    0,
  );
  const occupancyRate = totalSeatCapacity
    ? Math.round((totalBookedSeats / totalSeatCapacity) * 100)
    : 0;

  return {
    totals: {
      totalBuses,
      totalBookings: allBookings.length,
      confirmedBookings: confirmedBookings.length,
      pendingBookings: pendingBookings.length,
      totalBookedSeats,
      totalSeatCapacity,
      occupancyRate,
      totalRevenue,
      totalRevenueLabel: formatCurrency(totalRevenue),
    },
    recentBookings: allBookings.slice(0, 6),
    allBookings,
    routePerformance,
    busInventory,
  };
}

export {
  MAX_SEAT_NUMBER,
  attachPaymentReference,
  confirmBookingPayment,
  createAdminBus,
  createDraftBooking,
  findAvailableBuses,
  formatCurrency,
  getBookingById,
  getBookingByReference,
  getBusById,
  getLocations,
  getAdminDashboardData,
  listAdminBuses,
  listBookings,
  markReceiptEmailFailed,
  markReceiptEmailSent,
  normalizePassengerDetails,
  normalizeTripDetails,
  removeAdminBus,
  setBookingPaymentDetails,
  validatePassengerDetails,
  validateTripDetails,
};
