const HEALTH_URL = "https://scilingo-khtn-api.onrender.com/api/v1/health";

async function pingRender() {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(HEALTH_URL, {
      method: "GET",
      headers: { "User-Agent": "SciLingo-KeepAlive-Cron/1.0" },
      signal: AbortSignal.timeout(25000),
    });
    const latencyMs = Date.now() - startedAt;
    return {
      ok: res.ok,
      status: res.status,
      latencyMs,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
      checkedAt,
    };
  }
}

export default {
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(
      pingRender().then((res) => {
        console.log("KeepAlive:", JSON.stringify(res));
      }),
    );
  },

  async fetch() {
    const res = await pingRender();
    return Response.json({ target: HEALTH_URL, ...res });
  },
};
