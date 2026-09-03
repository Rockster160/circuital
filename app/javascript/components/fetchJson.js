export default function fetchJson(url, opts={}) {
  // Ensure headers object exists
  opts.headers = opts.headers || {};

  if (!opts.headers["Content-Type"]) {
    if (opts.body instanceof FormData) {
      opts.headers["Content-Type"] = "multipart/form-data";
    } else {
      opts.headers["Content-Type"] = "application/json";
    }
  }

  if (!opts.headers["Accept"]) {
    if (opts.body instanceof FormData) {
      opts.headers["Accept"] = "multipart/form-data";
    } else {
      opts.headers["Accept"] = "application/json";
    }
  }

  if (opts.headers["Content-Type"] == "application/json") {
    if (typeof opts.body === "object" && !(opts.body instanceof FormData)) {
      opts.body = JSON.stringify(opts.body);
    }
  }

  return fetch(url, opts).then(async (res) => {
    // Check for HTTP errors
    if (!res.ok) {
      throw requestError(res, await res.text());
    }
    // Parse the JSON, errors here will be caught by the .catch block
    const json = await res.json();
    return json;
  }).catch((err) => {
    // Handle any error (network, parsing, etc.)
    if (err.status) { throw err; }
    throw new Error(`Fetch error: ${err.message}`);
  });
}

// A rejected write usually comes back with something worth reading out - the
// validation messages - rather than just a status code.
function requestError(res, body) {
  let details = null;
  try {
    details = JSON.parse(body);
  } catch {
    // An error page rather than JSON, which the status alone describes
  }

  const messages = details && details.errors;
  const error = new Error(
    messages && messages.length ? messages.join(", ") : `HTTP error ${res.status}`,
  );
  error.status = res.status;
  error.details = details;
  error.body = body;

  return error;
}
