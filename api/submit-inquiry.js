const ALLOWED_SERVICES = new Set([
  "Website or web app",
  "iOS or mobile app",
  "AI video Generation",
  "Video editing",
  "UI/UX design for a product",
]);
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyUjAnb0WjZ07aL0t03f7XDGXfK4UctemcgJUeQ6F5CoWZVmbhbImI3LXR9ImxEcbsL/exec";

function sendJson(res, status, body) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(body);
}

function validateInquiry(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Invalid inquiry data.";
  }

  if (typeof body.website === "string" && body.website.trim()) {
    return "Inquiry could not be accepted.";
  }

  const { name, email, message, services } = body;
  if (
    typeof name !== "string" || name.trim().length < 1 || name.trim().length > 120 ||
    typeof email !== "string" || email.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof message !== "string" || message.trim().length < 1 || message.trim().length > 5000 ||
    !Array.isArray(services) || services.length < 1 || services.length > ALLOWED_SERVICES.size ||
    services.some((service) => typeof service !== "string" || !ALLOWED_SERVICES.has(service))
  ) {
    return "Please provide a name, valid email, project details, and at least one valid service.";
  }

  return null;
}

module.exports = async function submitInquiry(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { success: false, message: "Only POST requests are accepted." });
  }

  const validationMessage = validateInquiry(req.body);
  if (validationMessage) {
    return sendJson(res, 400, { success: false, message: validationMessage });
  }

  const sharedToken = process.env.GOOGLE_APPS_SCRIPT_TOKEN;
  if (!sharedToken) {
    console.error("Inquiry endpoint is missing its Apps Script token.");
    return sendJson(res, 503, {
      success: false,
      message: "The inquiry form is not configured yet. Please email Bharath directly.",
    });
  }

  let endpoint;
  try {
    endpoint = new URL(APPS_SCRIPT_URL);
  } catch {
    return sendJson(res, 503, {
      success: false,
      message: "The inquiry form endpoint is misconfigured. Please email Bharath directly.",
    });
  }

  if (endpoint.protocol !== "https:" || endpoint.hostname !== "script.google.com" || !endpoint.pathname.endsWith("/exec")) {
    return sendJson(res, 503, {
      success: false,
      message: "The Google Apps Script URL is invalid. Please check the Vercel configuration.",
    });
  }

  const origin = req.headers.origin;
  if (origin) {
    let originHost;
    try {
      originHost = new URL(origin).host;
    } catch {
      return sendJson(res, 403, { success: false, message: "This inquiry could not be accepted." });
    }
    if (originHost !== req.headers.host) {
      return sendJson(res, 403, { success: false, message: "This inquiry could not be accepted." });
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: sharedToken,
        name: req.body.name.trim(),
        email: req.body.email.trim(),
        message: req.body.message.trim(),
        services: req.body.services,
        source: origin || "",
        website: req.body.website || "",
      }),
      signal: AbortSignal.timeout(15000),
    });

    const responseText = await response.text();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch {
      console.error("Apps Script returned a non-JSON response", response.status, response.headers.get("content-type"));
      return sendJson(res, 502, {
        success: false,
        message: "Google Apps Script returned a non-JSON response. In Apps Script, deploy the latest version as a Web app, execute as you, and allow access to Anyone.",
      });
    }

    if (!response.ok || result.success !== true) {
      console.error("Apps Script rejected the inquiry", response.status);
      return sendJson(res, 502, {
        success: false,
        message: typeof result.message === "string"
          ? result.message
          : "Google Sheets could not save your inquiry. Please try again or email Bharath.",
      });
    }

    return sendJson(res, 200, { success: true });
  } catch (error) {
    console.error("Inquiry relay failed", error.message);
    return sendJson(res, 502, {
      success: false,
      message: "We couldn’t reach Google Sheets. Please try again or email Bharath.",
    });
  }
};
