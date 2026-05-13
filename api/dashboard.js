import axios from "axios";
import https from "https";

const httpsAgent = new https.Agent({
  rejectUnauthorized: false,
});

const cfg = {
  hostname: process.env.SMAX_HOSTNAME,
  tenantId: process.env.SMAX_TENANT_ID,
  login: process.env.SMAX_LOGIN,
  password: process.env.SMAX_PASSWORD,
};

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
 * Vercel API Handler
 */
export default async function handler(req, res) {
  try {
    const [total, tickets, ticketless, critical] =
      await Promise.all([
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

    const kbVotes =
      total - tickets - ticketless;

    const deflectionRate =
      total > 0
        ? Math.round((ticketless / total) * 100)
        : 0;

    return res.status(200).json({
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
    console.error(
      err?.response?.data || err.message
    );

    cachedToken = null;

    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}