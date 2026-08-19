// Skeleton Cloudflare Worker.
// Authentication produksi sebaiknya menggunakan Secret:
// PANEL_PASSWORD, SESSION_SECRET, dan UPSTREAM_API_TOKEN.
//
// Worker menjadi gerbang sebelum request diteruskan ke Cloudflare Tunnel.
// Source ini sengaja tidak menaruh secret di repository.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({success:true,service:"cloudflare-gateway"});
    }

    return new Response("Configure authentication and Tunnel routing in Cloudflare.", {
      status: 501,
      headers: {"content-type":"text/plain; charset=utf-8"}
    });
  }
};
