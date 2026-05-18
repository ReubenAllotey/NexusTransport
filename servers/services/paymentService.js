function getPaystackSecretKey() {
  return process.env.PAYSTACK_SECRET_KEY;
}

function ensurePaystackConfigured() {
  if (!getPaystackSecretKey()) {
    throw new Error("Paystack is not configured yet. Add PAYSTACK_SECRET_KEY to continue.");
  }
}

function mapChargeResponse(payload) {
  return {
    status: payload.data.status,
    reference: payload.data.reference,
    displayText: payload.data.display_text,
    gatewayResponse: payload.data.gateway_response,
    message: payload.message || payload.data.gateway_response || null,
  };
}

async function sendPaystackRequest(url, options = {}) {
  ensurePaystackConfigured();

  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${getPaystackSecretKey()}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  let payload = null;

  try {
    payload = await response.json();
  } catch {
    throw new Error("Paystack returned an unreadable response.");
  }

  if (!response.ok || payload.status === false) {
    throw new Error(payload?.message || "Unable to complete the Paystack request.");
  }

  return payload;
}

async function initializePayment({ booking, callbackUrl }) {
  const payload = await sendPaystackRequest("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: booking.passenger.email,
      amount: Math.round(booking.amount * 100),
      currency: booking.currency,
      channels: ["mobile_money"],
      callback_url: callbackUrl,
      metadata: {
        bookingId: booking.id,
        passengerName: booking.passenger.fullName,
        route: `${booking.trip.departure} to ${booking.trip.destination}`,
        bus: booking.bus.name,
      },
    }),
  });

  return {
    authorizationUrl: payload.data.authorization_url,
    accessCode: payload.data.access_code,
    reference: payload.data.reference,
  };
}

async function chargeMobileMoney({ booking, phone, provider }) {
  const payload = await sendPaystackRequest("https://api.paystack.co/charge", {
    method: "POST",
    body: JSON.stringify({
      email: booking.passenger.email,
      amount: Math.round(booking.amount * 100),
      currency: booking.currency,
      reference: booking.paymentReference ?? undefined,
      mobile_money: {
        phone,
        provider,
      },
      metadata: {
        bookingId: booking.id,
        passengerName: booking.passenger.fullName,
        route: `${booking.trip.departure} to ${booking.trip.destination}`,
        bus: booking.bus.name,
        mobileMoneyPhone: phone,
        mobileMoneyProvider: provider,
      },
    }),
  });

  return mapChargeResponse(payload);
}

async function submitPaymentOtp({ otp, reference }) {
  const payload = await sendPaystackRequest("https://api.paystack.co/charge/submit_otp", {
    method: "POST",
    body: JSON.stringify({
      otp,
      reference,
    }),
  });

  return mapChargeResponse(payload);
}

async function verifyPayment(reference) {
  const payload = await sendPaystackRequest(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
    },
  );

  return {
    status: payload.data.status,
    reference: payload.data.reference,
    paidAt: payload.data.paid_at,
    channel: payload.data.channel,
    currency: payload.data.currency,
    amount: payload.data.amount,
    gatewayResponse: payload.data.gateway_response,
  };
}

function validateVerifiedPayment(booking, payment) {
  const expectedAmount = Math.round(booking.amount * 100);

  if (payment.amount !== expectedAmount) {
    throw new Error("The verified Paystack amount does not match this booking.");
  }

  if (payment.currency !== booking.currency) {
    throw new Error("The verified Paystack currency does not match this booking.");
  }
}

export {
  chargeMobileMoney,
  initializePayment,
  submitPaymentOtp,
  validateVerifiedPayment,
  verifyPayment,
};
