require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const https = require("https");

const httpsAgent = new https.Agent({
  rejectUnauthorized: false,
});


const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

const cfg = {
  hostname: process.env.SMAX_HOSTNAME,
  tenantId: process.env.SMAX_TENANT_ID,
  login: process.env.SMAX_LOGIN,
  password: process.env.SMAX_PASSWORD,
};

console.log(
  cfg.hostname && cfg.tenantId && cfg.login && cfg.password ? 
  "super!" : "some err"
);

// const cred = {
//   SMAX_HOSTNAME: "us7-smax.saas.microfocus.com",
//   SMAX_TENANT_ID: "172635502",
//   SMAX_LOGIN: "SMAdmin@opentext.com",
//   SMAX_PASSWORD: "Admin_12345"
// };

// const cfg = {
//     hostname: cred.SMAX_HOSTNAME,
//     tenantId: cred.SMAX_TENANT_ID,
//     login:    cred.SMAX_LOGIN,
//     password: cred.SMAX_PASSWORD
// };

let cachedToken = null;

/**
 * Authenticate to SMAX
 */
async function getToken() {
  if (cachedToken) {
    return cachedToken;
  }

  const url =
    `https://${cfg.hostname}` +
    `/auth/authentication-endpoint/authenticate/token` +
    `?TENANTID=${cfg.tenantId}`;

  const response = await axios.post(
    url,
    {
      Login: cfg.login,
      Password: cfg.password,
    },
    {
      httpsAgent,
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  cachedToken = response.data;

  return cachedToken;
}

/**
 * Generic count fetcher
 */
async function fetchCount(entity, filter = "") {
  const token = await getToken();

  let url =
    `https://${cfg.hostname}` +
    `/rest/${cfg.tenantId}/ems/${entity}` +
    `?layout=Id&size=1`;

  if (filter) {
    url += `&filter=${encodeURIComponent(filter)}`;
  }

  const response = await axios.get(url, {
    httpsAgent,
    headers: {
      Cookie: `SMAX_AUTH_TOKEN=${token}`,
    },
  });

  return response.data?.meta?.total_count || 0;
}

/**
 * Dashboard API
 */
app.get("/api/dashboard", async (req, res) => {
  try {
    const [total, tickets, ticketless, critical] = await Promise.all([
      fetchCount("Interaction_c"),
      fetchCount(
        "Interaction_c",
        "Feedback_c = 'Human Agent Interaction'"
      ),
      fetchCount(
        "Interaction_c",
        "Feedback_c = 'Ticketless'"
      ),
      fetchCount(
        "Request",
        "Urgency = 'SevereDisruption'"
      ),
    ]);

    const kbVotes = total - tickets - ticketless;

    const deflectionRate =
      total > 0
        ? Math.round((ticketless / total) * 100)
        : 0;

    res.json({
      success: true,
      data: {
        total,
        tickets,
        ticketless,
        kbVotes,
        critical,
        deflectionRate,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error(err?.response?.data || err.message);

    cachedToken = null;

    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`SMAX backend running on port ${PORT}`);
});