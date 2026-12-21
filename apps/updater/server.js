// The updater's HTTP surface: three fixed routes, all behind a shared token.
// Requests carry no input that reaches Docker; they only pick which fixed job to run.

"use strict";

const crypto = require("node:crypto");

// Shorter tokens are refused outright, so a placeholder can't open the door.
const MIN_TOKEN_LENGTH = 24;

/** Compares hashes so neither the length nor the content leaks through timing. */
function sameToken(given, expected) {
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function bearer(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? "");
  return m ? m[1].trim() : null;
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

function createHandler({ token, updater, log = console.log }) {
  const configured = typeof token === "string" && token.length >= MIN_TOKEN_LENGTH;
  if (!configured) log(`UPDATER_TOKEN is missing or shorter than ${MIN_TOKEN_LENGTH} characters; refusing every request`);

  return async function handle(req, res) {
    // Nothing is read from the body; drain it so the socket is reusable.
    req.resume();
    if (!configured) return send(res, 503, { error: "Updater not configured" });
    const given = bearer(req);
    if (!given || !sameToken(given, token)) {
      log(`rejected ${req.method} ${req.url}: bad or missing token`);
      return send(res, 401, { error: "Unauthorized" });
    }

    const route = `${req.method} ${(req.url ?? "").split("?")[0]}`;
    try {
      switch (route) {
        case "GET /status":
          return send(res, 200, updater.status());
        case "GET /check":
          return send(res, 200, { ...(await updater.check()), ...pick(updater.status()) });
        case "POST /update":
          // Reply before the work starts, so the answer gets out before the web container restarts.
          return updater.startUpdate() ? send(res, 202, { status: "updating" }) : send(res, 409, { error: "An update is already running" });
        default:
          return send(res, 404, { error: "Not found" });
      }
    } catch (err) {
      log(`${route} failed: ${err.message}`);
      return send(res, 502, { error: err.message });
    }
  };
}

const pick = ({ updating, lastUpdate }) => ({ updating, lastUpdate });

module.exports = { createHandler, sameToken, MIN_TOKEN_LENGTH };
